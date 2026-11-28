import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Img } from "@/components/Img";
import { Silk } from "@/components/Silk";
import { campaign } from "@/content/campaign";

/** 05 Fit story: back-view photo on the left, headline and fit points on the right. */
export function FitStory() {
  const { fit } = campaign;
  return (
    <section className="section fit" data-tone="blush-taupe" aria-labelledby="fit-title">
      <div className="wash wash--fit" aria-hidden="true" />
      <div className="container fit__grid">
        <figure className="fit__figure" data-reveal>
          <Img
            src={fit.image.src}
            alt={fit.image.alt}
            width={fit.image.width}
            height={fit.image.height}
            sizes="(min-width: 900px) 52vw, 100vw"
            quality={85}
          />
        </figure>
        <div className="fit__copy" data-reveal>
          <h2 id="fit-title">
            {fit.title[0]}{" "}
            <br />
            {fit.title[1]}
          </h2>
          <span className="rule" aria-hidden="true" />
          <ul className="fit__points" role="list">
            {fit.points.map((p) => (
              <li key={p}>
                <span className="fit__point-icon" aria-hidden="true">
                  <Icon name="chevronRight" size={12} />
                </span>
                {p}
              </li>
            ))}
          </ul>
          <Link href={fit.cta.href} className="textlink">
            {fit.cta.label}
            <Icon name="arrow" size={16} />
          </Link>
        </div>
      </div>
      <Silk tone="sage" />
    </section>
  );
}
