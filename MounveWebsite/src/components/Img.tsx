import Image, { type ImageProps } from "next/image";

/** next/image that skips optimisation for SVG placeholders. Raster photography is optimised to AVIF/WebP. */
export function Img({ alt, ...props }: ImageProps) {
  const src = typeof props.src === "string" ? props.src : "";
  return <Image alt={alt} {...props} unoptimized={props.unoptimized ?? src.endsWith(".svg")} />;
}
