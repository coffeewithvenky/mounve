/**
 * Consent-aware analytics. Events are pushed to window.dataLayer (GTM-style)
 * only when NEXT_PUBLIC_ANALYTICS_ENABLED=true AND consent has been granted via
 * window.mounveConsent.grant(). Purchases are NOT tracked here — completed
 * orders happen in the provider's hosted checkout and must be reported there.
 */

export type AnalyticsEvent =
  | { name: "view_item"; item: AnalyticsItem }
  | { name: "select_variant"; item: AnalyticsItem }
  | { name: "add_to_cart"; item: AnalyticsItem; quantity: number }
  | { name: "update_cart"; variantId: string; quantity: number }
  | { name: "begin_checkout"; value: number; currency: string; itemCount: number };

export type AnalyticsItem = { productId: string; variantId?: string; name: string; price?: number; currency?: string };

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
    mounveConsent?: { granted: boolean; grant(): void; revoke(): void };
  }
}

const enabled = process.env.NEXT_PUBLIC_ANALYTICS_ENABLED === "true";
const CONSENT_KEY = "mounve_analytics_consent";

function consentGranted(): boolean {
  if (typeof window === "undefined") return false;
  if (!window.mounveConsent) {
    window.mounveConsent = {
      granted: localStorage.getItem(CONSENT_KEY) === "granted",
      grant() {
        this.granted = true;
        localStorage.setItem(CONSENT_KEY, "granted");
      },
      revoke() {
        this.granted = false;
        localStorage.removeItem(CONSENT_KEY);
      },
    };
  }
  return window.mounveConsent.granted;
}

/** De-duplicates identical events fired within a short window (e.g. React strict-mode double effects). */
let last: { key: string; at: number } | null = null;

export function track(event: AnalyticsEvent) {
  if (!enabled || !consentGranted()) return;
  const key = JSON.stringify(event);
  const now = Date.now();
  if (last && last.key === key && now - last.at < 1000) return;
  last = { key, at: now };
  (window.dataLayer ??= []).push({ event: event.name, ...event });
}
