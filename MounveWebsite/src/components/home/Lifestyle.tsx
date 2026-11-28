import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Img } from "@/components/Img";
import { campaign } from "@/content/campaign";

/** 09 Lifestyle / brand story + 10 Secondary lifestyle. */
export function Lifestyle() {
  const { story } = campaign;
  return (
    <section className="section lifestyle" data-tone="sage-warm" aria-labelledby="story-title">
      <div className="wash wash--story" aria-hidden="true" />
      <div className="container lifestyle__grid">
        <figure className="lifestyle__main" data-reveal>
          <Img
            src={story.image.src}
            alt={story.image.alt}
            width={story.image.width}
            height={story.image.height}
            sizes="(min-width: 900px) 58vw, 100vw"
            quality={85}
          />
        </figure>
        <div className="lifestyle__side">
          <div className="lifestyle__copy" data-reveal>
            <p className="eyebrow">{story.eyebrow}</p>
            <h2 id="story-title">{story.title}</h2>
            <p className="lede">{story.body}</p>
            <Link href={story.cta.href} className="textlink">
              {story.cta.label}
              <Icon name="arrow" size={16} />
            </Link>
          </div>
          <figure className="lifestyle__secondary" data-reveal>
            <Img
              src={story.secondary.src}
              alt={story.secondary.alt}
              width={story.secondary.width}
              height={story.secondary.height}
              sizes="(min-width: 900px) 38vw, 100vw"
              quality={85}
            />
          </figure>
        </div>
      </div>
    </section>
  );
}
