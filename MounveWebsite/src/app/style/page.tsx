import type { Metadata } from "next";
import Link from "next/link";
import { Img } from "@/components/Img";
import { colourPhoto, looks, neckGuide, pairings, shopHref, styleIntro } from "@/content/style";

export const metadata: Metadata = {
  title: "Style",
  description: "Six ways to style MOVE, the Mounve fitted tee, from weekends to evenings out.",
  alternates: { canonical: "/style" },
};

export default function StylePage() {
  return (
    <div className="container">
      <header className="page-head">
        <p className="eyebrow" style={{ margin: 0 }}>
          {styleIntro.eyebrow}
        </p>
        <h1>{styleIntro.title}</h1>
        <p className="lede">{styleIntro.lede}</p>
      </header>

      <ol className="looks" role="list" aria-label="Ways to wear MOVE">
        {looks.map((look) => {
          const img = colourPhoto(look.colour);
          return (
            <li key={look.line} className="look">
              <div className="look__media">
                <Img src={img.src} alt={img.alt} fill sizes="(min-width: 768px) 45vw, 100vw" quality={85} />
              </div>
              <div className="look__copy">
                <p className="eyebrow" style={{ margin: 0 }}>
                  {look.occasion}
                </p>
                <h2 className="look__line">{look.line}</h2>
                <p className="muted">{look.intro}</p>
                <p className="look__meta">
                  <span className="chip__dot" style={{ ["--chip" as string]: pairings.find((p) => p.colour === look.colour)?.swatch }} aria-hidden="true" />
                  {look.colour} · {look.neck}
                </p>
                <ul className="look__tips" role="list">
                  {look.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <Link href={shopHref(look.neck, look.colour)} className="btn btn--outline" style={{ justifySelf: "start" }}>
                  Shop this look
                </Link>
              </div>
            </li>
          );
        })}
      </ol>

      <section className="stylesection" aria-labelledby="neck-title">
        <h2 id="neck-title" className="stylesection__title">
          Which neck is yours?
        </h2>
        <div className="neckguide">
          {neckGuide.map((n) => (
            <article key={n.neck} className="neckguide__item">
              <h3>{n.neck}</h3>
              <p className="muted">{n.headline}</p>
              <ul className="look__tips" role="list">
                {n.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <Link href={shopHref(n.neck)} className="textlink">
                Shop {n.neck}
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="stylesection" aria-labelledby="pair-title">
        <h2 id="pair-title" className="stylesection__title">
          What goes with what
        </h2>
        <ul className="pairings" role="list">
          {pairings.map((p) => (
            <li key={p.colour} className="pairings__item">
              <span className="pairings__chip" style={{ ["--chip" as string]: p.swatch }} aria-hidden="true" />
              <div>
                <h3>{p.colour}</h3>
                <p className="muted">{p.ideas}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="stylesection stylesection--cta" aria-label="Shop MOVE">
        <p className="look__line">Move with ease. Own the day.</p>
        <Link href={shopHref()} className="btn">
          Shop MOVE
        </Link>
      </section>
    </div>
  );
}
