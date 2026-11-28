"use client";

import { useState } from "react";
import { Img } from "@/components/Img";
import type { Image } from "@/lib/commerce/types";

export function ProductGallery({ images, title }: { images: Image[]; title: string }) {
  const [active, setActive] = useState(0);
  // Reset to the first image whenever the image set changes (e.g. new colour).
  const [prevImages, setPrevImages] = useState(images);
  if (images !== prevImages) {
    setPrevImages(images);
    setActive(0);
  }
  const main = images[active] ?? images[0];
  if (!main) return <div className="gallery__main" aria-label={`${title}: no image available`} role="img" />;

  return (
    <div className="gallery">
      <div className="gallery__main">
        <Img
          key={main.url}
          src={main.url}
          alt={main.alt}
          width={main.width}
          height={main.height}
          sizes="(min-width: 900px) 58vw, 100vw"
          priority
        />
      </div>
      {images.length > 1 && (
        <div className="gallery__thumbs" role="group" aria-label="Product images">
          {images.map((img, i) => (
            <button
              key={img.url}
              type="button"
              className="gallery__thumb"
              aria-current={i === active}
              aria-label={`Show image ${i + 1} of ${images.length}`}
              onClick={() => setActive(i)}
            >
              <Img src={img.url} alt="" width={144} height={192} sizes="72px" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
