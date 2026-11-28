/**
 * Landing-page photo slots: the single source of truth for what photography the
 * site expects, organised by the section map in Ref/SectionBoard.png (01–10).
 * Used by scripts/import-photos.mjs and documented in Ref/photos/README.md.
 *
 *   width × height  output size (exact aspect ratio; the importer smart-crops to it)
 *   min             smallest acceptable source
 *   (placeholder fallbacks per slot live in src/content/images.ts)
 */
export const SLOTS = {
  // 01 Hero
  "hero-white": { width: 2400, height: 2000, min: [1800, 1500], alt: "Woman in a fitted white T-shirt relaxing in warm sunlight", brief: "01 Hero, white tee. Landscape. Subject on the right two-thirds, soft empty wall on the left for the headline, nothing important in the top 120px (header)." },
  "hero-white-portrait": { width: 1200, height: 1600, min: [900, 1200], alt: "Woman in a fitted white T-shirt relaxing in warm sunlight", brief: "01 Hero, mobile crop. Portrait 3:4, face in the upper third." },

  // 02–04 Category cards
  "category-v-neck": { width: 1200, height: 1600, min: [900, 1200], alt: "Woman in a fitted V-neck T-shirt", brief: "02 V-Neck card. Portrait 3:4, V-neck tee, chest-up, neckline clearly visible. Keep the bottom quarter calm: the title sits there." },
  "category-round-neck": { width: 1200, height: 1600, min: [900, 1200], alt: "Woman in a fitted round-neck T-shirt", brief: "03 Round Neck card. Portrait 3:4, round-neck tee, chest-up, neckline clearly visible. Same framing as 02." },
  "category-colours": { width: 1200, height: 1600, min: [900, 1200], alt: "Woman in a fitted T-shirt, one of five colours", brief: "04 Shop by Colour card. Portrait 3:4, any of the five colours, chest-up. Same framing as 02." },

  // 05 Fit story
  "fit-back": { width: 2000, height: 1450, min: [1500, 1080], alt: "Back view of a woman wearing a fitted rose-pink T-shirt", brief: "05 Fit story. Back / three-quarter-back view showing neckline, sleeve length and fit. Leave space above the head." },

  // 06 Colour story
  "colour-hangers": { width: 2400, height: 1200, min: [1800, 900], alt: "Fitted tees in every colour hanging on a wooden rail", brief: "06 Colour story. Every colourway on a wooden rail, warm wall. Keep the lower-left third calm (headline and swatches sit there)." },

  // 07 Fabric detail
  "fabric-detail": { width: 2000, height: 1400, min: [1500, 1050], alt: "Close-up of soft rose pink, beige and white fabric folds", brief: "07 Fabric detail. Macro of the real fabric in rose pink, beige and white folds, soft light. Keep the right third lighter (copy sits there)." },

  // 08 Product grid: flat studio shots per colour
  "product-black": { width: 1200, height: 1500, min: [900, 1125], alt: "Fitted black T-shirt, flat studio shot", brief: "08 Product grid, black. Flat/ghost-mannequin front shot on warm cream, centred, identical framing for every colour." },
  "product-white": { width: 1200, height: 1500, min: [900, 1125], alt: "Fitted white T-shirt, flat studio shot", brief: "08 Product grid, white. Same setup as black." },
  "product-brown": { width: 1200, height: 1500, min: [900, 1125], alt: "Fitted brown T-shirt, flat studio shot", brief: "08 Product grid, brown. Same setup as black." },
  "product-rose": { width: 1200, height: 1500, min: [900, 1125], alt: "Fitted rose pink T-shirt, flat studio shot", brief: "08 Product grid, rose pink. Same setup as black." },
  "product-beige": { width: 1200, height: 1500, min: [900, 1125], alt: "Fitted beige T-shirt, flat studio shot", brief: "08 Product grid, beige. Same setup as black." },

  // On-model shot per colour (product hover image + product page gallery)
  "card-black": { width: 1200, height: 1600, min: [900, 1200], alt: "Model in a fitted black T-shirt", brief: "On-model, black. Waist-up, centred, plain warm wall, consistent across colours." },
  "card-white": { width: 1200, height: 1600, min: [900, 1200], alt: "Model in a fitted white T-shirt", brief: "On-model, white. Same setup as black." },
  "card-brown": { width: 1200, height: 1600, min: [900, 1200], alt: "Model in a fitted brown T-shirt", brief: "On-model, brown. Same setup as black." },
  "card-rose": { width: 1200, height: 1600, min: [900, 1200], alt: "Model in a fitted rose pink T-shirt", brief: "On-model, rose pink. Same setup as black." },
  "card-beige": { width: 1200, height: 1600, min: [900, 1200], alt: "Model in a fitted beige T-shirt", brief: "On-model, beige. Same setup as black." },

  // 09–10 Lifestyle
  "story-lifestyle": { width: 2400, height: 1220, min: [1800, 900], alt: "Woman relaxing in sunlight in a brown T-shirt", brief: "09 Lifestyle / brand story. Wide, relaxed, brown tee, plants and warm wall." },
  "story-secondary": { width: 2000, height: 1220, min: [1500, 900], alt: "Woman in a fitted rose-pink T-shirt in warm sunlight", brief: "10 Secondary lifestyle. Rose pink tee, chest-up, leaves in frame." },
};
