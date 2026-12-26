import Image from "next/image";
import { site } from "@/lib/site";
import { withBasePath } from "@/lib/base-path";

/**
 * The ORIGINAL approved Mounve logo. Displayed from public/brand/mounve-logo.png, the
 * supplied artwork with only its white background made transparent (verified to
 * match the original when composited over white). Served unoptimised so it is never
 * re-encoded. The hover effect (lift + a sheen clipped to the logo's own shape) never edits the artwork.
 * If no logo is configured, a dashed, labelled placeholder is shown instead.
 */
export function Logo({ priority = false, size = "header" }: { priority?: boolean; size?: "header" | "footer" }) {
  if (site.logo) {
    const src = withBasePath(site.logo.src);
    return (
      <span className={`logo logo--${size}`} style={{ ["--logo-src" as string]: `url("${src}")` }}>
        <Image
          className={`logo-img logo-img--${size}`}
          src={src}
          alt="Mounve"
          width={site.logo.width}
          height={site.logo.height}
          priority={priority}
          unoptimized
        />
        <span className="logo__sheen" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="logo-placeholder" role="img" aria-label="Mounve (logo placeholder)">
      <span className="logo-placeholder__name" aria-hidden="true">
        Mounve
      </span>
      <span className="logo-placeholder__tag" aria-hidden="true">
        Logo placeholder
      </span>
    </span>
  );
}
