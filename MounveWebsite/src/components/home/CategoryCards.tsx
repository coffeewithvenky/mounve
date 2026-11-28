import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Img } from "@/components/Img";
import { campaign } from "@/content/campaign";

/** 02–04 Category cards: tall editorial photos with the title and a short line over the lower edge. */
export function CategoryCards() {
  return (
    <section className="section categories" data-tone="blush-taupe" aria-label="Shop by category">
      <div className="wash wash--categories" aria-hidden="true" />
      <div className="container">
        <ul className="categories__grid" role="list">
          {campaign.categories.map((c) => (
            <li key={c.href} data-reveal>
              <Link href={c.href} className="category-card">
                <Img
                  src={c.image.src}
                  alt={c.image.alt}
                  width={c.image.width}
                  height={c.image.height}
                  sizes="(min-width: 768px) 33vw, 82vw"
                  quality={85}
                />
                <span className="category-card__label">
                  <span className="category-card__title">{c.title}</span>
                  <span className="category-card__subtitle">
                    {c.subtitle}
                    <Icon name="arrow" size={14} />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
