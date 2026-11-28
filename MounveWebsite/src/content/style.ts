import { photo, type PhotoSlot, type SiteImage } from "./images";

/**
 * Styling page copy. These are outfit SUGGESTIONS, not product claims: they
 * name no fabric, stretch or fit properties. Each look links to a real
 * neck type + colour combination from the catalogue.
 */

export const NECKS = ["V-Neck", "Round Neck"] as const;
export type Neck = (typeof NECKS)[number];

export type Colour = "Black" | "White" | "Brown" | "Rose Pink" | "Beige";

const COLOUR_SLOT: Record<Colour, PhotoSlot> = {
  Black: "card-black",
  White: "card-white",
  Brown: "card-brown",
  "Rose Pink": "card-rose",
  Beige: "card-beige",
};

export const colourPhoto = (c: Colour): SiteImage => photo(COLOUR_SLOT[c]);

export type Look = {
  /** The line of the MOUNVE rhyme this look belongs to. */
  line: string;
  occasion: string;
  intro: string;
  neck: Neck;
  colour: Colour;
  tips: string[];
};

export const styleIntro = {
  eyebrow: "Style",
  title: "Made for how you move.",
  lede: "One tee, six ways to wear it: a look for every line of our rhyme.",
};

export const looks: Look[] = [
  {
    line: "Move with ease.",
    occasion: "Weekends & errands",
    intro: "Your easiest outfit, still put together.",
    neck: "Round Neck",
    colour: "Beige",
    tips: [
      "High-waisted straight jeans and white sneakers.",
      "Tuck in the front only for shape without effort.",
      "Add a tote and sunglasses, and you're out the door.",
    ],
  },
  {
    line: "Own the day.",
    occasion: "Work & meetings",
    intro: "A clean base under sharper pieces.",
    neck: "V-Neck",
    colour: "White",
    tips: [
      "Under a tailored blazer with straight trousers.",
      "A slim belt defines the waist.",
      "A fine chain or small pendant sits neatly in the V.",
    ],
  },
  {
    line: "Unbothered, free.",
    occasion: "Travel & off-duty",
    intro: "Pieces that go together without thinking.",
    neck: "V-Neck",
    colour: "Brown",
    tips: [
      "Wide-leg or cargo trousers with clean sneakers.",
      "An open shirt or light jacket on top for the airport.",
      "A crossbody bag keeps your hands free.",
    ],
  },
  {
    line: "Never fade away.",
    occasion: "Evenings out",
    intro: "Dress it up without changing the tee.",
    neck: "V-Neck",
    colour: "Black",
    tips: [
      "A satin or midi skirt with boots or heels.",
      "Gold earrings and a structured mini bag.",
      "A leather jacket once it cools down.",
    ],
  },
  {
    line: "Vibe your way.",
    occasion: "Colour play",
    intro: "Let one colour lead and keep the rest quiet.",
    neck: "Round Neck",
    colour: "Rose Pink",
    tips: [
      "Pair with beige or white for a soft, tonal look.",
      "Or go contrast with light-wash denim.",
      "Pearl or silver jewellery keeps it fresh.",
    ],
  },
  {
    line: "Evolve and stay.",
    occasion: "Layering through the year",
    intro: "One tee that keeps up as your wardrobe changes.",
    neck: "Round Neck",
    colour: "Black",
    tips: [
      "Under a denim jacket, cardigan or open shirt.",
      "Swap trousers for a skirt and the same tee goes from day to dinner.",
      "Keep it as the base and change everything else.",
    ],
  },
];

export const neckGuide: { neck: Neck; headline: string; points: string[] }[] = [
  {
    neck: "V-Neck",
    headline: "Open and easy",
    points: ["Works with layered necklaces and pendants.", "Sits well under an open-collar shirt.", "Try it with your hair up."],
  },
  {
    neck: "Round Neck",
    headline: "Clean and classic",
    points: ["A tidy base under blazers and cardigans.", "Gives statement earrings the spotlight.", "Easy to dress up with a scarf."],
  },
];

export const pairings: { colour: Colour; swatch: string; ideas: string }[] = [
  { colour: "Black", swatch: "#1F1C1B", ideas: "Beige trousers, white denim or a gold chain." },
  { colour: "White", swatch: "#F4F1EA", ideas: "Blue denim, a tan belt, or all-white and tonal." },
  { colour: "Brown", swatch: "#4B3026", ideas: "Cream wide-leg trousers, denim or olive." },
  { colour: "Rose Pink", swatch: "#D9B0B1", ideas: "Beige or white bottoms, light denim, pearls." },
  { colour: "Beige", swatch: "#D6C2A6", ideas: "Black trousers, brown leather or a rose-pink cardigan." },
];

export const shopHref = (neck?: Neck, colour?: Colour) => {
  const q = new URLSearchParams();
  if (neck) q.set("neck", neck);
  if (colour) q.set("colour", colour);
  const s = q.toString();
  return `/products/move${s ? `?${s}` : ""}`;
};
