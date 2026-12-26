import { describe, expect, it } from "vitest";
import { withBasePath } from "./base-path";

describe("withBasePath", () => {
  it("prefixes root-relative URLs only", () => {
    expect(withBasePath("/images/a.webp", "/store")).toBe("/store/images/a.webp");
    expect(withBasePath("https://cdn.example.com/a.webp", "/store")).toBe("https://cdn.example.com/a.webp");
    expect(withBasePath("//cdn.example.com/a.webp", "/store")).toBe("//cdn.example.com/a.webp");
  });

  it("leaves URLs alone at the domain root", () => {
    expect(withBasePath("/images/a.webp", "")).toBe("/images/a.webp");
  });
});
