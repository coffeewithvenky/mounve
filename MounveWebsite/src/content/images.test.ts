import { describe, expect, it, vi } from "vitest";

vi.mock("./photo-manifest.json", () => ({
  default: {
    "hero-white": { src: "/images/campaign/hero-white.webp", width: 2400, height: 2000, alt: "Imported hero" },
  },
}));

const { photo, hasPhoto } = await import("./images");

describe("photo slots", () => {
  it("prefers an imported photo", () => {
    expect(hasPhoto("hero-white")).toBe(true);
    expect(photo("hero-white")).toMatchObject({ src: "/images/campaign/hero-white.webp", width: 2400 });
  });

  it("falls back to the concept placeholder for slots without a photo", () => {
    expect(hasPhoto("fit-back")).toBe(false);
    expect(photo("fit-back").src).toBe("/images/placeholders/board-fit-back.webp");
  });
});
