import type { NextConfig } from "next";
import { basePath } from "./src/lib/base-path";

const nextConfig: NextConfig = {
  basePath,
  images: {
    formats: ["image/avif", "image/webp"],
    // 85 for editorial showcase photography, 75 (default) everywhere else.
    qualities: [75, 85],
  },
  async headers() {
    // Preview deployments show demo prices and stock, so keep them out of search results.
    return process.env.NEXT_PUBLIC_NOINDEX === "true"
      ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }]
      : [];
  },
};

export default nextConfig;
