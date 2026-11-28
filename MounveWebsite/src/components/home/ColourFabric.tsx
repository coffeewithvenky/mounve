import Link from "next/link";
import { Img } from "@/components/Img";
import { campaign } from "@/content/campaign";

/**
 * 06 Colour story + 07 Fabric detail, side by side on desktop as in the section
 * board. Swatches link to the shop only for colours that exist in the catalogue.
 */
export function ColourFabric({ available }: { available: string[] }) {
  const { colours, fabric } = campaign;
  return (
    <section className="section colourfabric" data-tone="blush-sage" aria-label="Colour and fabric">
      <div className="wash wash--colours" aria-hidden="true" />
      <div className="container colourfabric__grid">
        <article className="panel-photo panel-photo--colours" aria-labelledby="colours-title" data-reveal>
          <Img
            className="panel-photo__img"
            src={colours.image.src}
            alt={colours.image.alt}
            width={colours.image.width}
            height={colours.image.height}
            sizes="(min-width: 900px) 55vw, 100vw"
            quality={85}
          />
          <div className="panel-photo__copy">
            <h2 id="colours-title" className="panel-photo__title">
              {colours.title[0]}{" "}
              <br />
              {colours.title[1]}
            </h2>
            <ul className="colour-dots" role="list" aria-label="Colour palette">
              {colours.palette.map((c) => {
                const dot = <span className="colour-dot" style={{ ["--chip" as string]: c.swatch }} aria-hidden="true" />;
                return (
                  <li key={c.name}>
                    {available.includes(c.name) ? (
                      <Link href={`/collections/all?colour=${encodeURIComponent(c.name)}`} aria-label={`Shop ${c.name}`} title={c.name}>
                        {dot}
                      </Link>
                    ) : (
                      <span role="img" aria-label={`${c.name} (palette inspiration)`} title={c.name}>
                        {dot}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </article>

        <article className="panel-photo panel-photo--fabric" aria-labelledby="fabric-title" data-reveal>
          <Img
            className="panel-photo__img"
            src={fabric.image.src}
            alt={fabric.image.alt}
            width={fabric.image.width}
            height={fabric.image.height}
            sizes="(min-width: 900px) 45vw, 100vw"
            quality={85}
          />
          <div className="panel-photo__copy">
            <span className="rule" aria-hidden="true" />
            <h2 id="fabric-title" className="panel-photo__title">
              {fabric.lines.map((line, i) => (
                <span key={line}>
                  {line}
                  {i < fabric.lines.length - 1 && (
                    <>
                      {" "}
                      <br />
                    </>
                  )}
                </span>
              ))}
            </h2>
            <span className="rule" aria-hidden="true" />
          </div>
        </article>
      </div>
    </section>
  );
}
