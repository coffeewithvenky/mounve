/**
 * Builds the TEMPORARY placeholder imagery in public/images/placeholders/ from the
 * supplied reference boards, and copies the original logo to public/brand/.
 *
 *   Ref/SectionBoard.png  target homepage layout (01–10); text-free areas only
 *   Ref/AssetBoard.png    individual product / model / fabric tiles
 *   Ref/Draft.jpeg        earlier draft (on-model product cards)
 *   Ref/Placeholders.jpeg first moodboard (one lifestyle shot)
 *
 * Source tiles are small (~130–770px). For sharp results, set MOUNVE_UPSCALER
 * to a Real-ESRGAN ncnn-vulkan executable (https://github.com/xinntao/Real-ESRGAN);
 * every crop is then AI-upscaled 4×. Without it, crops are resized 3× with
 * Lanczos (softer). Real photography imported via `npm run photos` always wins.
 *
 *   MOUNVE_UPSCALER="C:/tools/realesrgan/realesrgan-ncnn-vulkan.exe" npm run images:concept
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import sharp from "sharp";

const root = process.cwd();
const OUT = join(root, "public", "images", "placeholders");
const MANIFEST = join(root, "src", "content", "concept-images.json");
const UPSCALER = process.env.MOUNVE_UPSCALER;
const AI = Boolean(UPSCALER && existsSync(UPSCALER));

mkdirSync(OUT, { recursive: true });
mkdirSync(join(root, "public", "brand"), { recursive: true });

/* ------------------------------------------------------------------ Logo */

// Original logo: byte-for-byte copy. Never re-encode, recolour or crop it.
copyFileSync(join(root, "Ref", "Logo.jpeg"), join(root, "public", "brand", "mounve-logo.jpeg"));

/**
 * Transparent display copy of the SAME artwork: "colour-to-alpha" against white.
 * Each pixel's alpha is how far it is from white; its colour is un-blended so that
 * compositing it over white reproduces the original exactly. Artwork pixels keep
 * their original colour, and the dimensions, proportions and framing are unchanged.
 * Replace with an official transparent master when the owner supplies one.
 */
{
  const { data, info } = await sharp(join(root, "Ref", "Logo.jpeg")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    // Treat near-white JPEG noise as background.
    const a = Math.max(255 - r, 255 - g, 255 - b) / 255;
    const alpha = a < 0.04 ? 0 : a;
    const unblend = (c) => (alpha === 0 ? 0 : Math.round(255 - (255 - c) / alpha));
    out[j] = unblend(r);
    out[j + 1] = unblend(g);
    out[j + 2] = unblend(b);
    out[j + 3] = Math.round(alpha * 255);
  }
  await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(join(root, "public", "brand", "mounve-logo.png"));
}

/* ---------------------------------------------------------------- Crops */

const SECTION = join(root, "Ref", "SectionBoard.png");
const BOARD = join(root, "Ref", "AssetBoard.png");
const DRAFT = join(root, "Ref", "Draft.jpeg");
const MOOD = join(root, "Ref", "Placeholders.jpeg");

/**
 * [left, top, width, height] in each source. Bounds were detected from the boards'
 * gutters and sit just inside them. They avoid baked-in text, icons, wishlist
 * hearts, and the label/tag/packaging tiles whose lotus mark is NOT the Mounve logo.
 */
const JOBS = {
  // Section board: categories stop above their titles; fabric stops left of its copy.
  "section-core-tees": { src: SECTION, box: [821, 0, 265, 285], alt: "Woman in a fitted cream T-shirt looking down, hair in a loose bun" },
  "section-pastel-edit": { src: SECTION, box: [1094, 0, 281, 285], alt: "Woman in a fitted blush-pink T-shirt against a soft pink wall" },
  "section-neutrals": { src: SECTION, box: [1383, 0, 288, 285], alt: "Woman in a fitted sage-green T-shirt against a warm neutral wall" },
  "section-fabric": { src: SECTION, box: [1117, 388, 368, 254], alt: "Close-up of soft blush, sage and cream fabric folds" },
  "section-lifestyle": { src: SECTION, box: [790, 668, 477, 242], alt: "Woman reclining in a fitted espresso-brown T-shirt and cream trousers beside a sunlit wall" },
  "section-secondary": { src: SECTION, box: [1275, 668, 395, 242], alt: "Woman in a fitted sky-blue T-shirt in warm sunlight beside green leaves" },

  // Asset board
  "board-hero-ivory": { src: BOARD, box: [170, 0, 480, 369], alt: "Woman with long dark hair in a fitted cream T-shirt, relaxing in warm sunlight beside a leafy plant" },
  "board-hero-ivory-portrait": { src: BOARD, box: [280, 0, 277, 369], alt: "Woman with long dark hair in a fitted cream T-shirt, relaxing in warm sunlight" },
  "board-model-blush": { src: BOARD, box: [772, 0, 251, 369], alt: "Woman in a fitted blush-pink T-shirt, looking up into the light" },
  "board-model-sage": { src: BOARD, box: [1032, 0, 249, 369], alt: "Woman in a fitted sage-green T-shirt in warm sunlight" },
  "board-model-espresso": { src: BOARD, box: [1290, 0, 244, 369], alt: "Woman in a fitted espresso-brown T-shirt, one hand in her hair" },
  "board-model-black": { src: BOARD, box: [318, 593, 271, 218], alt: "Woman in a fitted black T-shirt, eyes closed in the sun" },
  "board-model-sky": { src: BOARD, box: [597, 593, 300, 218], alt: "Woman in a fitted sky-blue T-shirt resting against a sunlit wall" },
  // The tile cuts off at the top of the bun: padTop adds soft, out-of-focus headroom.
  "board-fit-back": { src: BOARD, box: [2, 593, 307, 218], alt: "Back view of a woman wearing a fitted blush-pink T-shirt, hair in a loose bun" },
  "board-hangers": { src: BOARD, box: [1093, 377, 441, 207], alt: "Fitted tees in cream, blush, sage, taupe, espresso, black and sky blue hanging on a wooden rail" },
  "board-product-cream": { src: BOARD, box: [2, 375, 180, 211], alt: "Fitted cream T-shirt, flat studio shot" },
  "board-product-blush": { src: BOARD, box: [187, 375, 175, 211], alt: "Fitted blush-pink T-shirt, flat studio shot" },
  "board-product-sage": { src: BOARD, box: [367, 375, 176, 211], alt: "Fitted sage-green T-shirt, flat studio shot" },
  "board-product-espresso": { src: BOARD, box: [548, 375, 175, 211], alt: "Fitted espresso-brown T-shirt, flat studio shot" },
  "board-product-black": { src: BOARD, box: [727, 375, 176, 211], alt: "Fitted black T-shirt, flat studio shot" },
  "board-product-sky": { src: BOARD, box: [908, 375, 176, 211], alt: "Fitted sky-blue T-shirt, flat studio shot" },

  // Draft: on-model product cards (crops avoid the draft's heart icons).
  "card-cream": { src: DRAFT, box: [62, 1055, 138, 157], alt: "Model in a fitted cream T-shirt and white jeans" },
  "card-blush": { src: DRAFT, box: [246, 1055, 140, 157], alt: "Model in a fitted blush-pink T-shirt" },
  "card-sage": { src: DRAFT, box: [436, 1055, 128, 157], alt: "Model in a fitted sage-green T-shirt" },
  "card-black": { src: DRAFT, box: [613, 1055, 142, 157], alt: "Model in a fitted black T-shirt, one arm raised" },
  "card-sky": { src: DRAFT, box: [806, 1055, 126, 157], alt: "Model in a fitted sky-blue T-shirt" },

  // First moodboard
  "lifestyle-chocolate": { src: MOOD, box: [1105, 813, 431, 211], alt: "Woman reclining in a fitted chocolate-brown T-shirt and cream trousers" },
};

/**
 * Adds headroom above an image whose subject touches the top edge: the top rows are
 * mirrored upward and heavily blurred, so the page's top fade dissolves over soft,
 * out-of-focus hair/wall instead of a hard crop line.
 */
async function withHeadroom(buffer, ratio) {
  const { width, height } = await sharp(buffer).metadata();
  const pad = Math.round(height * ratio);
  // Wall colour: the average of the top-left and top-right corners of the photo.
  const corner = async (left) =>
    (await sharp(buffer).extract({ left, top: 0, width: Math.round(width * 0.12), height: Math.round(height * 0.12) }).stats()).channels
      .slice(0, 3)
      .map((c) => Math.round(c.mean));
  const [l, r] = [await corner(0), await corner(width - Math.round(width * 0.12))];
  const wall = l.map((v, i) => Math.round((v + r[i]) / 2));
  const fade = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${pad}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(${wall})" stop-opacity="1"/><stop offset="0.75" stop-color="rgb(${wall})" stop-opacity="0.55"/><stop offset="1" stop-color="rgb(${wall})" stop-opacity="0.2"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  );
  const strip = await sharp(buffer)
    .extract({ left: 0, top: 0, width, height: pad })
    .flip()
    .blur(Math.max(8, pad / 5))
    .composite([{ input: fade }])
    .png()
    .toBuffer();
  return sharp({ create: { width, height: height + pad, channels: 3, background: "#f3ece4" } })
    .composite([
      { input: strip, top: 0, left: 0 },
      { input: buffer, top: pad, left: 0 },
    ])
    .png()
    .toBuffer();
}

const work = mkdtempSync(join(tmpdir(), "mounve-crops-"));
const manifest = {};

try {
  for (const [name, { src, box, alt, padTop }] of Object.entries(JOBS)) {
    const [left, top, width, height] = box;
    const crop = sharp(src).extract({ left, top, width, height });
    let pipeline;
    if (AI) {
      // Real-ESRGAN (realesrgan-x4plus, general photos) reconstructs detail at 4×.
      const input = join(work, `${name}.png`);
      const upscaled = join(work, `${name}-x4.png`);
      await crop.png().toFile(input);
      execFileSync(UPSCALER, ["-i", input, "-o", upscaled, "-n", "realesrgan-x4plus", "-s", "4", "-m", join(dirname(UPSCALER), "models")], {
        stdio: "ignore",
      });
      pipeline = sharp(upscaled);
    } else {
      pipeline = crop.resize(width * 3, height * 3, { kernel: "lanczos3" }).sharpen({ sigma: 0.6 });
    }
    if (padTop) pipeline = sharp(await withHeadroom(await pipeline.png().toBuffer(), padTop));
    const file = join(OUT, `${name}.webp`);
    const info = await pipeline.webp({ quality: AI ? 86 : 82, effort: 5, smartSubsample: true }).toFile(file);
    manifest[name] = { src: `/images/placeholders/${name}.webp`, width: info.width, height: info.height, alt };
    process.stdout.write(`${AI ? "AI 4×" : "Lanczos 3×"}  ${name} → ${info.width}×${info.height}\n`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
console.log(`\nWrote ${Object.keys(manifest).length} images (${AI ? "AI-upscaled with Real-ESRGAN" : "Lanczos; set MOUNVE_UPSCALER for AI upscaling"}) to ${OUT}`);
