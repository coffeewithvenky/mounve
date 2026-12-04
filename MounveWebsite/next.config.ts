import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    formats: ["image/avif", "image/webp"],
    // 85 for editorial showcase photography, 75 (default) everywhere else.
    qualities: [75, 85],
  },
};

export default nextConfig;
