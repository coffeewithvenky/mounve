import path from "node:path";
import type { NextConfig } from "next";

const root = path.join(__dirname, "../..");
const dev = process.env.NODE_ENV !== "production";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Product images are stored with the API's public address.
  `img-src 'self' data: blob: https:${dev ? " http:" : ""}`,
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  transpilePackages: ["@mounve/shared"],
  turbopack: { root },
  // Set in the Docker build, for a small image.
  ...(process.env.NEXT_STANDALONE ? { output: "standalone" as const, outputFileTracingRoot: root } : {}),
  poweredByHeader: false,
  // The browser talks only to this site, so the sign-in cookie stays first-party. In production
  // Caddy sends /api straight to the API, which then sees each person's own address.
  // These addresses are fixed when the app is built.
  rewrites: async () =>
    ["api", "uploads"].map((path) => ({
      source: `/${path}/:path*`,
      destination: `${process.env.API_ORIGIN || "http://127.0.0.1:4000"}/${path}/:path*`,
    })),
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        // Password-reset links carry a token in the address.
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    },
  ],
};

export default config;
