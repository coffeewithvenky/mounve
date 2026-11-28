import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact",
  description: "Get in touch with Mounve about sizing, styling or your order.",
  alternates: { canonical: "/contact" },
};

const TOPICS = [
  { label: "Sizing help", subject: "Sizing help" },
  { label: "Styling advice", subject: "Styling advice" },
  { label: "My order", subject: "My order" },
  { label: "Something else", subject: "Hello Mounve" },
];

const HELP = [
  { title: "Not sure of your size?", text: "Measure yourself and compare with the chart.", href: "/fit-guide", cta: "Fit guide" },
  { title: "Need outfit ideas?", text: "Six ways to wear MOVE, from work to evenings out.", href: "/style", cta: "Style" },
  { title: "Ready to pick yours?", text: "Choose your neck, colour and size.", href: "/products/move", cta: "Shop MOVE" },
];

export default function ContactPage() {
  const { email, whatsapp, phone, hours } = site.contact;
  const channels = [
    email && { label: "Email", value: email, href: `mailto:${email}` },
    whatsapp && { label: "WhatsApp", value: `+${whatsapp}`, href: `https://wa.me/${whatsapp}` },
    phone && { label: "Phone", value: phone, href: `tel:${phone.replace(/[^\d+]/g, "")}` },
    ...site.social.map((s) => ({ label: s.label, value: `Message us on ${s.label}`, href: s.href })),
  ].filter((c): c is { label: string; value: string; href: string } => Boolean(c));

  return (
    <div className="container">
      <header className="page-head">
        <p className="eyebrow" style={{ margin: 0 }}>
          Contact
        </p>
        <h1>We&apos;re happy to help.</h1>
        <p className="lede">Questions about sizing, styling or your order? Say hello.</p>
      </header>

      {channels.length > 0 ? (
        <section className="contact" aria-labelledby="contact-title">
          <h2 id="contact-title" className="visually-hidden">
            Ways to reach us
          </h2>
          <ul className="contact__channels" role="list">
            {channels.map((c) => (
              <li key={c.label}>
                <a
                  href={c.href}
                  className="contactcard"
                  {...(c.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                >
                  <span className="contactcard__label">{c.label}</span>
                  <span className="contactcard__value">
                    {c.value}
                    <Icon name="arrow" size={16} />
                  </span>
                </a>
              </li>
            ))}
          </ul>
          {hours && <p className="small muted">{hours}</p>}
          {email && (
            <div className="contact__topics" role="group" aria-label="What can we help with?">
              <p className="small muted" style={{ margin: 0 }}>
                What can we help with?
              </p>
              <div className="contact__chips">
                {TOPICS.map((t) => (
                  <a key={t.label} className="chip" href={`mailto:${email}?subject=${encodeURIComponent(t.subject)}`}>
                    {t.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>
      ) : (
        <p className="muted" style={{ maxWidth: "48ch" }}>
          Our contact details are on their way. In the meantime, the links below answer most questions.
        </p>
      )}

      <section className="stylesection" aria-labelledby="quick-title">
        <h2 id="quick-title" className="stylesection__title">
          Quick answers
        </h2>
        <ul className="pairings" role="list">
          {HELP.map((h) => (
            <li key={h.href} style={{ display: "grid", gap: 8, alignContent: "start" }}>
              <h3 style={{ margin: 0 }}>{h.title}</h3>
              <p className="muted" style={{ margin: 0 }}>
                {h.text}
              </p>
              <Link href={h.href} className="textlink" style={{ justifySelf: "start" }}>
                {h.cta}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
