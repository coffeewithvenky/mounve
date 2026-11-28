/**
 * Imports real photography from Ref/photos/ into the site.
 *
 *   1. Put files in Ref/photos/ named after a slot, e.g. hero-cream.jpg
 *      (jpg, jpeg, png, webp, tif or tiff). See Ref/photos/README.md for every slot.
 *   2. Run: npm run photos
 *
 * Each photo is auto-rotated (EXIF), smart-cropped to the slot's exact aspect
 * ratio (keeps the most salient region), resized to the slot size, and saved as
 * a high-quality WebP in public/images/campaign/. Sizes and alt text are written
 * to src/content/photo-manifest.json, which the site prefers over placeholders.
 * Optional: Ref/photos/alt.json { "slot-name": "Custom alt text" }.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join, basename } from "node:path";
import sharp from "sharp";
import { SLOTS } from "./photo-slots.mjs";

const root = process.cwd();
const IN = join(root, "Ref", "photos");
const OUT = join(root, "public", "images", "campaign");
const MANIFEST = join(root, "src", "content", "photo-manifest.json");
const EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"]);

mkdirSync(IN, { recursive: true });
mkdirSync(OUT, { recursive: true });

const altOverrides = existsSync(join(IN, "alt.json")) ? JSON.parse(readFileSync(join(IN, "alt.json"), "utf8")) : {};
const files = readdirSync(IN).filter((f) => EXTS.has(extname(f).toLowerCase()));
const manifest = {};
const unknown = [];
const warnings = [];

for (const file of files) {
  const slot = basename(file, extname(file)).toLowerCase();
  const spec = SLOTS[slot];
  if (!spec) {
    unknown.push(file);
    continue;
  }
  const src = sharp(join(IN, file)).rotate();
  const meta = await src.metadata();
  // After EXIF rotation, width/height may swap.
  const rotated = (meta.orientation ?? 1) >= 5;
  const w = rotated ? meta.height : meta.width;
  const h = rotated ? meta.width : meta.height;
  const [minW, minH] = spec.min;
  if (w < minW || h < minH) {
    warnings.push(`${file}: ${w}×${h} is below the recommended minimum ${minW}×${minH}; it will look soft.`);
  }
  // Never upscale beyond the source: keep the slot aspect, cap at source size.
  const scale = Math.min(1, w / spec.width, h / spec.height);
  const outW = Math.round(spec.width * scale);
  const outH = Math.round(spec.height * scale);
  const info = await src
    .resize(outW, outH, { fit: "cover", position: sharp.strategy.attention, kernel: "lanczos3" })
    .webp({ quality: 88, effort: 6, smartSubsample: true })
    .toFile(join(OUT, `${slot}.webp`));
  manifest[slot] = {
    src: `/images/campaign/${slot}.webp`,
    width: info.width,
    height: info.height,
    alt: altOverrides[slot] ?? spec.alt,
  };
  console.log(`✓ ${file} → ${slot}.webp (${info.width}×${info.height}, ${Math.round(info.size / 1024)} KB)`);
}

writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");

const missing = Object.keys(SLOTS).filter((s) => !manifest[s]);
console.log(`\nImported ${Object.keys(manifest).length}/${Object.keys(SLOTS).length} slots.`);
if (missing.length) console.log(`Still using placeholders for: ${missing.join(", ")}`);
if (unknown.length) console.log(`Ignored (name doesn't match a slot): ${unknown.join(", ")}`);
for (const w of warnings) console.warn(`⚠ ${w}`);
