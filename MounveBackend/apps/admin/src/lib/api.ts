/**
 * Calls the API. The 15-minute access token lives only in memory; the refresh token is an
 * httpOnly cookie this code can't read. An expired token is renewed and the call repeated,
 * so nobody is signed out halfway through a job.
 */
let accessToken: string | null = null;
let renewing: Promise<boolean> | null = null;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Body = { success?: boolean; error?: string; details?: { field: string; message: string }[] };

function messageFrom(status: number, body: Body | null): string {
  if (body?.details?.length) return body.details.map((d) => d.message).join(" ");
  if (status === 429) return "Too many requests. Wait a minute, then try again.";
  return body?.error || `Something went wrong on the server (${status}).`;
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const form = body instanceof FormData;
  try {
    return await fetch(`/api${path}`, {
      method,
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(body !== undefined && !form ? { "Content-Type": "application/json" } : {}),
      },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      method === "GET"
        ? "The server didn't answer. Check your connection."
        : "The server didn't answer. Refresh to see whether this went through before trying again.",
    );
  }
}

async function renew(): Promise<boolean> {
  const res = await send("POST", "/auth/refresh");
  if (res.ok) {
    accessToken = ((await res.json()) as { data: { accessToken: string } }).data.accessToken;
    return true;
  }
  accessToken = null;
  if (res.status === 400 || res.status === 401) return false;
  throw new ApiError(res.status, messageFrom(res.status, null));
}

/**
 * Each refresh token works once, and using one again later signs the person out everywhere. So calls in
 * this tab share one renewal, and a lock makes other tabs wait their turn.
 */
function renewOnce(): Promise<boolean> {
  const locked = async () => (navigator.locks ? await navigator.locks.request("mounve-session", renew) : renew());
  return (renewing ??= locked().finally(() => {
    renewing = null;
  }));
}

/** The staff layout listens for this and shows the sign-in page. */
export const SIGNED_OUT = "mounve:signed-out";

function signedOut(): never {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SIGNED_OUT));
  throw new ApiError(401, "Please sign in again.");
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!accessToken && !(await renewOnce())) signedOut();
  let res = await send(method, path, body);
  if (res.status === 401) {
    if (!(await renewOnce())) signedOut();
    res = await send(method, path, body);
  }
  return read<T>(res);
}

async function read<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => null)) as (Body & T) | null;
  if (!res.ok || !body?.success) throw new ApiError(res.status, messageFrom(res.status, body));
  return body;
}

export const api = {
  get: <T>(path: string) => call<T>("GET", path),
  post: <T>(path: string, body: unknown = {}) => call<T>("POST", path, body),
  patch: <T>(path: string, body: unknown) => call<T>("PATCH", path, body),
  delete: <T>(path: string) => call<T>("DELETE", path),
};

/** For people who aren't signed in yet. */
export const publicPost = async <T>(path: string, body: unknown) => read<T>(await send("POST", path, body));

export async function signIn(email: string, password: string): Promise<void> {
  const { data } = await publicPost<{ data: { accessToken: string; user: { role: string } } }>("/auth/login", { email, password });
  if (data.user.role !== "ADMIN" && data.user.role !== "SUPER_ADMIN") throw new ApiError(403, "This account can't use the admin.");
  accessToken = data.accessToken;
}

export async function signOut(): Promise<void> {
  await api.post("/auth/logout").catch((err: unknown) => {
    if (!(err instanceof ApiError && err.status === 401)) throw err;
  });
  accessToken = null;
}
