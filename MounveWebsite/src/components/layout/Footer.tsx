import Link from "next/link";
import { Logo } from "@/components/Logo";
import { NewsletterForm } from "@/components/NewsletterForm";
import { site } from "@/lib/site";

const shop = [
  { label: "Shop MOVE", href: "/products/move" },
  { label: "Style", href: "/style" },
  { label: "Colours", href: "/colours" },
  { label: "Fit Guide", href: "/fit-guide" },
  { label: "Wishlist", href: "/wishlist" },
];
const help = [
  { label: "Our Story", href: "/pages/our-story" },
  { label: "Shipping & Returns", href: "/pages/shipping-returns" },
  { label: "Contact", href: "/contact" },
  { label: "Privacy Policy", href: "/pages/privacy" },
  { label: "Terms", href: "/pages/terms" },
];

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__grid">
          <div style={{ display: "grid", gap: 16, alignContent: "start", justifyItems: "start" }}>
            <Link href="/" aria-label="Mounve home">
              <Logo size="footer" />
            </Link>
            <p className="muted" style={{ maxWidth: "32ch" }}>
              {site.tagline}
            </p>
          </div>
          <nav aria-labelledby="footer-shop">
            <h2 id="footer-shop">Shop</h2>
            <ul role="list">
              {shop.map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-labelledby="footer-help">
            <h2 id="footer-help">Mounve</h2>
            <ul role="list">
              {help.map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <div>
            {site.newsletterEnabled && <NewsletterForm />}
            {site.social.length > 0 && (
              <nav aria-labelledby="footer-social" style={{ marginTop: site.newsletterEnabled ? 24 : 0 }}>
                <h2 id="footer-social">Follow</h2>
                <ul role="list">
                  {site.social.map((s) => (
                    <li key={s.label}>
                      <a href={s.href} target="_blank" rel="noopener noreferrer">
                        {s.label}
                        <span className="visually-hidden"> (opens in a new tab)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
        </div>
        <div className="footer__base">
          <span>
            © {new Date().getFullYear()} {site.name}
          </span>
          {site.gstin && <span className="muted">GSTIN: {site.gstin}</span>}
        </div>
      </div>
    </footer>
  );
}
