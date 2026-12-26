const IST = "Asia/Kolkata";

export const rupees = (n: number): string =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);

export const count = (n: number): string => n.toLocaleString("en-IN");

export const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;

export const dateTime = (iso: string): string =>
  new Date(iso).toLocaleString("en-IN", { timeZone: IST, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** For a plain calendar day such as "2026-12-22". */
export const day = (date: string): string =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });

/** A positive amount with at most two decimals, or null. */
export function parseRupees(text: string): number | null {
  const clean = text.replace(/[₹,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(clean) && Number(clean) > 0 ? Number(clean) : null;
}

/** A whole number from 0, or null. */
export const parseCount = (text: string): number | null => (/^\d{1,5}$/.test(text.trim()) ? Number(text) : null);

export const slugify = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
