import { expect, test, type Page } from "@playwright/test";

// Must match the base path the app was built with.
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/**
 * End-to-end checks against the demo catalogue.
 * Run: npm run test:e2e
 */

const consoleErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

test.describe("homepage", () => {
  test("renders the editorial journey without console errors", async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto(BASE + "/");
    await expect(page.getByRole("heading", { level: 1, name: "Feel good in your fit." })).toBeVisible();
    for (const name of ["A fit that moves with you.", "Premium essentials in colours you love.", "Soft. Breathable. Made for real life.", "Everyday essentials for a fuller you."]) {
      await expect(page.getByRole("heading", { name })).toBeAttached();
    }
    await expect(page.getByRole("img", { name: "Mounve", exact: true }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const width of [375, 390, 768, 1024, 1440]) {
    test(`has no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(BASE + "/");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("every internal link on the homepage resolves", async ({ page, request }) => {
    await page.goto(BASE + "/");
    const hrefs = await page.$$eval("a[href^='/']", (as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
    expect(hrefs.length).toBeGreaterThan(10);
    for (const href of hrefs) {
      const res = await request.get(href);
      expect(res.status(), href).toBe(200);
    }
  });

  test("decorative gradient never intercepts clicks and is hidden from AT", async ({ page }) => {
    await page.goto(BASE + "/");
    const gradient = page.locator(".living-gradient");
    await expect(gradient).toHaveAttribute("aria-hidden", "true");
    expect(await gradient.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  });
});

test.describe("motion preferences", () => {
  test("reduced motion disables pointer tracking", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE + "/");
    await expect(page.locator(".living-gradient")).toHaveAttribute("data-pointer", "off");
    await ctx.close();
  });
});

test.describe("shopping journey", () => {
  test("select variant, add to bag, change quantity, remove", async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto(BASE + "/products/move?colour=Rose%20Pink");
    await expect(page.getByRole("heading", { level: 1, name: "MOVE" })).toBeVisible();
    await expect(page.getByText("Colour: Rose Pink")).toBeVisible();

    // Size is required before adding.
    const add = page.getByRole("button", { name: "Select neck type" });
    await add.click();
    await expect(page.getByRole("status").filter({ hasText: "Please choose a neck type and size" })).toBeVisible();

    await page.getByRole("radio", { name: "V-Neck", exact: true }).check({ force: true });
    await expect(page.getByRole("button", { name: "Select a size" })).toBeVisible();

    // Sold-out combinations cannot be added.
    await page.getByRole("radio", { name: "XL, sold out" }).check({ force: true });
    await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();

    await page.getByRole("radio", { name: "M", exact: true }).check({ force: true });
    await page.getByRole("button", { name: "Add to bag" }).click();

    const drawer = page.getByRole("dialog", { name: /Your bag/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("link", { name: "MOVE" })).toBeVisible();
    await expect(drawer.getByText("Neck type: V-Neck · Colour: Rose Pink · Size: M")).toBeVisible();

    await drawer.getByRole("button", { name: "Increase quantity" }).click();
    await expect(drawer.getByRole("heading", { name: "Your bag (2)" })).toBeVisible();
    await expect(drawer.getByText("₹2,980").first()).toBeVisible();

    // Demo mode: checkout is honestly unavailable.
    await expect(drawer.getByRole("button", { name: "Checkout" })).toBeDisabled();

    await drawer.getByRole("button", { name: "Close bag" }).focus();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    // The header is inert while the modal drawer is open, so check the live count after closing.
    await expect(page.getByRole("button", { name: "Shopping bag, 2 items" })).toBeVisible();

    await page.goto(BASE + "/cart");
    await expect(page.getByRole("heading", { level: 1, name: "Your bag" })).toBeVisible();
    await page.getByRole("button", { name: /Remove MOVE/ }).click();
    await expect(page.getByText("Your bag is empty.")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("colour change updates the gallery and the shareable URL", async ({ page }) => {
    await page.goto(BASE + "/products/move");
    await expect(page).toHaveURL(/colour=Black/);
    await page.locator("label.swatch").filter({ has: page.getByRole("radio", { name: "Beige" }) }).click();
    await expect(page).toHaveURL(/colour=Beige/);
    await expect(page.locator(".gallery__main img")).toHaveAttribute("alt", /in Beige/);
  });

  test("collection colour filter narrows products", async ({ page }) => {
    await page.goto(BASE + "/collections/all?colour=Brown");
    await expect(page.getByText(/products? in Brown/)).toBeVisible();
    const titles = await page.locator(".product-card__title").allTextContents();
    expect(titles).toEqual(["MOVE"]);
  });
});

test.describe("scroll tape", () => {
  const opacityOf = (page: Page, text: string) =>
    page.locator(".scrolltape__line", { hasText: text }).evaluate((el) => Number(getComputedStyle(el).opacity));

  test("carries the rhyme in vertical text and blends between lines as you scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE + "/");
    const tape = page.locator(".scrolltape");
    await expect(tape).toHaveAttribute("aria-hidden", "true");
    await expect(tape).toBeVisible();
    expect(await page.locator(".scrolltape__line").first().evaluate((el) => getComputedStyle(el).writingMode)).toBe("vertical-rl");

    await expect.poll(() => opacityOf(page, "Move with ease.")).toBeGreaterThan(0.7);
    expect(await opacityOf(page, "Evolve and stay.")).toBeLessThan(0.1);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => opacityOf(page, "Evolve and stay.")).toBeGreaterThan(0.7);
    expect(await opacityOf(page, "Move with ease.")).toBeLessThan(0.1);
  });

  test("stays hidden on pages that barely scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE + "/pages/privacy");
    await expect(page.locator(".scrolltape")).toBeHidden();
  });
});

test.describe("style page", () => {
  test("shows six looks that link to a real neck and colour", async ({ page }) => {
    await page.goto(BASE + "/style");
    await expect(page.getByRole("heading", { level: 1, name: "Made for how you move." })).toBeVisible();
    await expect(page.locator(".look")).toHaveCount(6);
    await page.getByRole("link", { name: "Shop this look" }).first().click();
    await expect(page).toHaveURL(/\/products\/move\?.*neck=Round(\+|%20)Neck/);
    await expect(page.getByText("Neck type: Round Neck")).toBeVisible();
  });
});

test.describe("keyboard & navigation", () => {
  test("mobile menu opens, traps focus in a dialog and closes on Escape", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + "/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await expect(menu).toBeVisible();
    // showModal() moves focus into the dialog; wait for it before sending Escape.
    await expect(menu.getByRole("button", { name: "Close menu" })).toBeFocused();
    await page.waitForTimeout(400); // let the slide-in transition settle
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();
  });

  test("skip link moves focus to main content", async ({ page }) => {
    await page.goto(BASE + "/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  });
});

test("a single collection result fills the phone grid", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(BASE + "/collections/all?colour=Brown");
  const grid = page.locator(".product-grid");
  await expect(grid.locator(":scope > li:only-child")).toBeVisible();
  expect(await grid.evaluate((el) => el.clientWidth - el.firstElementChild!.clientWidth)).toBeLessThanOrEqual(1);
});
