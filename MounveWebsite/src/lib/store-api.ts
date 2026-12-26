import "server-only";
import { headers } from "next/headers";
import { CommerceError } from "./commerce/types";

/** A refusal or failure from the Mounve API. `userMessage` is safe to show. */
export class StoreApiError extends CommerceError {
  constructor(
    public readonly status: number,
    public readonly code: string | null,
    userMessage: string,
    /** The rest of the API's answer, e.g. the new quote when the total has changed. */
    public readonly body: Record<string, unknown> = {},
  ) {
    super(`Mounve API answered ${status}${code ? ` (${code})` : ""}`, userMessage);
  }
}

type Options = { method?: "GET" | "POST" | "PATCH"; body?: unknown; cartToken?: string; idempotencyKey?: string; timeoutMs?: number };

/** The proxy in front appends the real address last. The API rate-limits by it. */
async function shopperIp(): Promise<string | undefined> {
  return (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim();
}

/** Calls /api/store/*. Only ever from the server: the key must not reach a browser. */
export async function storeApi<T extends object>(path: string, options: Options = {}): Promise<T> {
  const origin = process.env.MOUNVE_API_ORIGIN?.trim();
  const key = process.env.STOREFRONT_API_KEY?.trim();
  if (!origin || !key) throw new StoreApiError(0, "NOT_CONFIGURED", "Ordering isn't available right now.");

  const ip = await shopperIp();
  let response: Response;
  try {
    response = await fetch(new URL(`/api/store${path}`, origin), {
      method: options.method ?? "GET",
      headers: {
        "X-Storefront-Key": key,
        ...(ip ? { "X-Shopper-IP": ip } : {}),
        ...(options.cartToken ? { "X-Cart-Token": options.cartToken } : {}),
        ...(options.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
        ...(options.method && options.method !== "GET" ? { "Content-Type": "application/json" } : {}),
      },
      body: options.method && options.method !== "GET" ? JSON.stringify(options.body ?? {}) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
    });
  } catch (err) {
    console.error("Mounve API did not answer", path.split("/")[1], err instanceof Error ? err.message : err);
    throw new StoreApiError(0, "UNREACHABLE", "We couldn't reach the shop just now. Please try again.");
  }

  const body = (await response.json().catch(() => null)) as (T & { success?: boolean; code?: string; error?: string }) | null;
  if (response.ok && body?.success) return body;
  if (response.status === 429) throw new StoreApiError(429, "TOO_MANY", "Too many attempts. Please wait a minute and try again.");
  // Messages with a code are written for shoppers. Anything else is internal.
  const message = body?.code && body.error ? body.error : "Something went wrong. Please try again.";
  throw new StoreApiError(response.status, body?.code ?? null, message, { ...body });
}
