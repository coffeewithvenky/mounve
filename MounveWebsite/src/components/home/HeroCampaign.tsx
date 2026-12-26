import Link from "next/link";
import { getImageProps } from "next/image";
import { Icon } from "@/components/Icon";
import { Silk } from "@/components/Silk";
import { campaign } from "@/content/campaign";
import { withBasePath } from "@/lib/base-path";

/**
 * 01 Hero. Full-bleed editorial photo (landscape from 768px, portrait on phones)
 * that dissolves into the canvas; headline, body and one CTA on the left.
 */
export function HeroCampaign() {
  const { hero } = campaign;
  const common = { alt: hero.image.alt, quality: 85, priority: true } as const;
  const {
    props: { srcSet: desktopSet },
  } = getImageProps({ ...hero.image, src: withBasePath(hero.image.src), ...common, sizes: "68vw" });
  const { props: mobile } = getImageProps({ ...hero.portrait, src: withBasePath(hero.portrait.src), ...common, sizes: "100vw" });

  return (
    <section className="section hero" data-tone="blush" aria-labelledby="hero-title">
      <div className="wash wash--hero" aria-hidden="true" />
      <div className="hero__media">
        <picture>
          <source media="(min-width: 768px)" srcSet={desktopSet} sizes="68vw" />
          {/* eslint-disable-next-line jsx-a11y/alt-text -- alt is supplied via getImageProps */}
          <img {...mobile} />
        </picture>
      </div>

      <div className="container hero__inner">
        <div className="hero__copy">
          <h1 id="hero-title" className="hero__title">
            {hero.title[0]}{" "}
            <br />
            {hero.title[1]}
          </h1>
          <p className="hero__body">{hero.body}</p>
          <div className="hero__actions">
            <Link href={hero.cta.href} className="btn">
              {hero.cta.label}
              <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
      </div>

      <Silk tone="blush" />
    </section>
  );
}
