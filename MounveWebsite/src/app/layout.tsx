import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { LivingGradient } from "@/components/LivingGradient";
import { RevealObserver } from "@/components/RevealObserver";
import { ScrollTape } from "@/components/ScrollTape";
import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { CartProvider } from "@/components/cart/CartProvider";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { WishlistProvider } from "@/components/wishlist/WishlistProvider";
import { site, siteUrl } from "@/lib/site";

const inter = localFont({ src: "./fonts/inter.woff2", weight: "100 900", variable: "--font-inter", display: "swap" });
const fraunces = localFont({ src: "./fonts/fraunces.woff2", weight: "100 900", variable: "--font-fraunces", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: `${site.name} — Feel good in your fit`, template: `%s · ${site.name}` },
  description: site.description,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: site.name, locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#f5f0e9",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <CartProvider>
          <WishlistProvider>
            <div className="site">
              <LivingGradient />
              <AnnouncementBar />
              <Header />
              <main id="main">{children}</main>
              <Footer />
            </div>
            <CartDrawer />
          </WishlistProvider>
        </CartProvider>
        <RevealObserver />
        <ScrollTape />
      </body>
    </html>
  );
}
