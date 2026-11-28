"use server";

export type SubscribeState = { status: "idle" } | { status: "success" } | { status: "error"; message: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Forwards the address to NEWSLETTER_ENDPOINT server-side so provider credentials never reach the browser. */
export async function subscribe(_prev: SubscribeState, form: FormData): Promise<SubscribeState> {
  const email = String(form.get("email") ?? "").trim();
  if (!EMAIL_RE.test(email)) return { status: "error", message: "Please enter a valid email address." };
  const endpoint = process.env.NEWSLETTER_ENDPOINT;
  if (!endpoint) return { status: "error", message: "Newsletter sign-up isn't available right now." };
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Newsletter endpoint returned ${res.status}`);
    return { status: "success" };
  } catch (err) {
    console.error(err);
    return { status: "error", message: "We couldn't sign you up. Please try again." };
  }
}
