# Landing-page photography

Drop high-resolution photos in this folder, named after the slot below (any of .jpg, .jpeg, .png, .webp, .tif). Then run:

```bash
npm run photos
```

Each photo is auto-rotated, smart-cropped to the slot's exact aspect ratio (keeping the most important area), resized and saved as a high-quality WebP in `public/images/campaign/`. The site switches from placeholder to real photo automatically, slot by slot. Missing slots keep their placeholders. The importer warns if a photo is below the minimum size and never upscales.

Optional: add `alt.json` here to set custom alt text, e.g. `{ "hero-white": "Model in the white V-Neck Tee" }`.

## Shot list

| Slot (file name) | Output size | Minimum source | Direction |
| --- | --- | --- | --- |
| `hero-white` | 2400 × 2000 | 1800 × 1500 | 01 Hero, white tee. Landscape. Subject on the right two-thirds, soft empty wall on the left for the headline, nothing important in the top 120px (header). |
| `hero-white-portrait` | 1200 × 1600 | 900 × 1200 | 01 Hero, mobile crop. Portrait 3:4, face in the upper third. |
| `category-v-neck` | 1200 × 1600 | 900 × 1200 | 02 V-Neck card. Portrait 3:4, V-neck tee, chest-up, neckline clearly visible. Keep the bottom quarter calm: the title sits there. |
| `category-round-neck` | 1200 × 1600 | 900 × 1200 | 03 Round Neck card. Portrait 3:4, round-neck tee, chest-up, neckline clearly visible. Same framing as 02. |
| `category-colours` | 1200 × 1600 | 900 × 1200 | 04 Shop by Colour card. Portrait 3:4, any of the five colours, chest-up. Same framing as 02. |
| `fit-back` | 2000 × 1450 | 1500 × 1080 | 05 Fit story. Back / three-quarter-back view showing neckline, sleeve length and fit. Leave space above the head. |
| `colour-hangers` | 2400 × 1200 | 1800 × 900 | 06 Colour story. Every colourway on a wooden rail, warm wall. Keep the lower-left third calm (headline and swatches sit there). |
| `fabric-detail` | 2000 × 1400 | 1500 × 1050 | 07 Fabric detail. Macro of the real fabric in rose pink, beige and white folds, soft light. Keep the right third lighter (copy sits there). |
| `product-black` | 1200 × 1500 | 900 × 1125 | 08 Product grid, black. Flat/ghost-mannequin front shot on warm cream, centred, identical framing for every colour. |
| `product-white` | 1200 × 1500 | 900 × 1125 | 08 Product grid, white. Same setup as black. |
| `product-brown` | 1200 × 1500 | 900 × 1125 | 08 Product grid, brown. Same setup as black. |
| `product-rose` | 1200 × 1500 | 900 × 1125 | 08 Product grid, rose pink. Same setup as black. |
| `product-beige` | 1200 × 1500 | 900 × 1125 | 08 Product grid, beige. Same setup as black. |
| `card-black` | 1200 × 1600 | 900 × 1200 | On-model, black. Waist-up, centred, plain warm wall, consistent across colours. |
| `card-white` | 1200 × 1600 | 900 × 1200 | On-model, white. Same setup as black. |
| `card-brown` | 1200 × 1600 | 900 × 1200 | On-model, brown. Same setup as black. |
| `card-rose` | 1200 × 1600 | 900 × 1200 | On-model, rose pink. Same setup as black. |
| `card-beige` | 1200 × 1600 | 900 × 1200 | On-model, beige. Same setup as black. |
| `story-lifestyle` | 2400 × 1220 | 1800 × 900 | 09 Lifestyle / brand story. Wide, relaxed, brown tee, plants and warm wall. |
| `story-secondary` | 2000 × 1220 | 1500 × 900 | 10 Secondary lifestyle. Rose pink tee, chest-up, leaves in frame. |

## Overall direction (layout: Ref/SectionBoard.png, sections 01–10)

- Warm natural sunlight, soft shadows (leaf shadows welcome), warm ivory or cream walls.
- One consistent model look and the same retouching across all shots.
- Five colourways: Black, White, Brown, Rose Pink and Beige, in both V-neck and round-neck.
- Shoot wider than needed and leave breathing room around the subject. The site fades photo edges into the background, so nothing important should touch the frame edges.
- Export at full resolution in sRGB. The importer handles compression.
