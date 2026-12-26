/** Sub-path the site is served under, e.g. "/store". Empty at the domain root. Fixed at build time. */
export const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").trim().replace(/\/+$/, "");

/**
 * Prefixes a root-relative URL with the base path. next/link does this itself; next/image,
 * CSS url() and plain HTML attributes do not.
 */
export function withBasePath(url: string, base = basePath): string {
  return url.startsWith("/") && !url.startsWith("//") ? `${base}${url}` : url;
}
