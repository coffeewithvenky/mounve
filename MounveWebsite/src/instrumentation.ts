/** Stops a misconfigured shop at startup rather than at a shopper's first click on "Add to bag". */
export function register() {
  if (process.env.NODE_ENV !== "production") return;
  if (!process.env.MOUNVE_API_ORIGIN?.trim()) {
    if (process.env.MOUNVE_DEMO === "true") return;
    throw new Error("Set MOUNVE_API_ORIGIN, or MOUNVE_DEMO=true for a preview with placeholder products.");
  }
  if ((process.env.STOREFRONT_API_KEY?.trim().length ?? 0) < 16) {
    throw new Error("STOREFRONT_API_KEY must be set, to the same value as the Mounve API's.");
  }
}
