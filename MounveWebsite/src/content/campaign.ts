import { photo } from "./images";

/**
 * Homepage copy and imagery, following the section map in Ref/SectionBoard.png
 * (01–10). Images resolve through photo slots: real photography imported with
 * `npm run photos` (see Ref/photos/README.md), falling back to placeholders.
 */
export const campaign = {
  // 01 Hero
  hero: {
    title: ["Feel good", "in your fit."],
    body: "Thoughtfully designed essentials for the way you move.",
    cta: { label: "Shop MOVE", href: "/products/move" },
    image: photo("hero-white"),
    portrait: photo("hero-white-portrait"),
  },

  // 02–04 Category cards
  categories: [
    { title: "V-Neck", subtitle: "Shop the V-neck tee", href: "/products/move?neck=V-Neck", image: photo("category-v-neck") },
    { title: "Round Neck", subtitle: "Shop the round-neck tee", href: "/products/move?neck=Round%20Neck", image: photo("category-round-neck") },
    { title: "Colours", subtitle: "Five shades to choose from", href: "/colours", image: photo("category-colours") },
  ],

  // 05 Fit story
  fit: {
    title: ["A fit that", "moves with you."],
    /**
     * Copy from the section board. These are PRODUCT CLAIMS: confirm each one
     * against the real garment specification before launch.
     */
    points: ["Flattering neckline", "Perfect sleeve length", "Soft & breathable cotton blend"],
    cta: { label: "Explore the fit", href: "/fit-guide" },
    image: photo("fit-back"),
  },

  // 06 Colour story
  colours: {
    title: ["Premium essentials", "in colours you love."],
    image: photo("colour-hangers"),
    /** The five colourways; a swatch links to the shop only when that colour is in the catalogue. */
    palette: [
      { name: "Black", swatch: "#1F1C1B" },
      { name: "White", swatch: "#F4F1EA" },
      { name: "Brown", swatch: "#4B3026" },
      { name: "Rose Pink", swatch: "#D9B0B1" },
      { name: "Beige", swatch: "#D6C2A6" },
    ],
  },

  // 07 Fabric detail. PRODUCT CLAIMS: confirm before launch.
  fabric: {
    lines: ["Soft.", "Breathable.", "Made for real life."],
    image: photo("fabric-detail"),
  },

  // 08 Product grid
  products: { title: "Shop the essentials", cta: { label: "Shop MOVE", href: "/products/move" } },

  // 09–10 Lifestyle / brand story
  story: {
    eyebrow: "Mounve",
    title: "Everyday essentials for a fuller you.",
    body: "More than t-shirts. A mindset for how you show up, every day.",
    cta: { label: "Our story", href: "/pages/our-story" },
    image: photo("story-lifestyle"),
    secondary: photo("story-secondary"),
  },
};
