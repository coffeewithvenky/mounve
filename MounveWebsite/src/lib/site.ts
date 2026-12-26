/** Site-wide configuration sourced from environment variables (see .env.example). */

import { basePath } from "./base-path";

/** Public URL of the storefront, including the base path. NEXT_PUBLIC_SITE_URL is the origin only. */
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "") + basePath;

export const site = {
  name: "Mounve",
  tagline: "Move. Evolve. Become.",
  description: "Thoughtfully designed fitted essentials for the way you move.",
  announcement: process.env.NEXT_PUBLIC_ANNOUNCEMENT?.trim() || null,
  // Original supplied logo with its white background made transparent (artwork unchanged;
  // see scripts/extract-concept-images.mjs). The untouched original is /brand/mounve-logo.jpeg. Override via env if a
  // transparent/SVG master is provided later. Intrinsic size keeps the aspect ratio exact.
  logo: {
    src: process.env.NEXT_PUBLIC_LOGO_SRC || "/brand/mounve-logo.png",
    width: Number(process.env.NEXT_PUBLIC_LOGO_WIDTH) || 1280,
    height: Number(process.env.NEXT_PUBLIC_LOGO_HEIGHT) || 350,
  } as { src: string; width: number; height: number } | null,
  social: [
    { label: "Instagram", href: process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM },
    { label: "TikTok", href: process.env.NEXT_PUBLIC_SOCIAL_TIKTOK },
    { label: "Pinterest", href: process.env.NEXT_PUBLIC_SOCIAL_PINTEREST },
  ].filter((s): s is { label: string; href: string } => Boolean(s.href)),
  /** GST registration number, shown in the footer. Override with NEXT_PUBLIC_GSTIN. */
  gstin: process.env.NEXT_PUBLIC_GSTIN?.trim() || "37AIWPP4951B1ZU",
  contact: {
    email: process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null,
    /** Digits only, with country code (e.g. 919876543210). */
    whatsapp: process.env.NEXT_PUBLIC_CONTACT_WHATSAPP?.replace(/\D/g, "") || null,
    phone: process.env.NEXT_PUBLIC_CONTACT_PHONE?.trim() || null,
    hours: process.env.NEXT_PUBLIC_CONTACT_HOURS?.trim() || null,
  },
  newsletterEnabled: Boolean(process.env.NEWSLETTER_ENDPOINT),
  locale: "en-IN",
};

export const mainNav = [
  { label: "Shop MOVE", href: "/products/move" },
  { label: "Style", href: "/style" },
  { label: "Colours", href: "/colours" },
  { label: "Fit Guide", href: "/fit-guide" },
  { label: "Our Story", href: "/pages/our-story" },
];
