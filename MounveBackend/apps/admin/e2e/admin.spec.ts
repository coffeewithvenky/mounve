import path from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { PASSWORD, staffEmail } from "./ports";

const shot = async (page: Page, info: TestInfo, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, `${info.project.name}-${name}.png`), fullPage: true });
};

async function signIn(page: Page, info: TestInfo, to = "/", email = staffEmail(info.project.name)) {
  await page.goto(to);
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

async function openOrder(page: Page, info: TestInfo, who: string) {
  await signIn(page, info, `/orders?queue=all&q=${encodeURIComponent(`${who} ${info.project.name}`)}`);
  await page.getByRole("link", { name: /^MV-/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^MV-/ })).toBeVisible();
}

const noSidewaysScroll = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

test("signing in, moving around and signing out", async ({ page }, info) => {
  const problems: string[] = [];
  page.on("pageerror", (err) => problems.push(err.message));
  page.on("console", (m) => {
    // While signed out, the API refuses these two calls.
    const refused = /\/api\/auth\/(login|refresh)$/.test(m.location().url) && /status of 40[01]|ERR_FAILED/.test(m.text());
    if (m.type() === "error" && !refused) problems.push(`${m.text()} ${m.location().url}`);
  });

  await page.goto("/sign-in");
  await shot(page, info, "sign-in");
  const email = staffEmail(info.project.name, "signout");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\w/ })).toContainText("don't match");

  await signIn(page, info, "/", email);
  await expect(page.getByRole("heading", { name: "To do" })).toBeVisible();
  await expect(page.getByText("Sold out").first()).toBeVisible();
  await noSidewaysScroll(page);
  await shot(page, info, "home");
  if (info.project.name === "mobile") {
    const original = page.viewportSize()!;
    const nav = page.getByRole("navigation", { name: "Admin" });
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: original.height });
      await expect(nav.getByRole("link", { name: "Settings" })).toBeInViewport({ ratio: 1 });
      expect(await nav.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    }
    await page.setViewportSize(original);
  }

  for (const name of ["Orders", "Products", "Sales", "Settings"]) {
    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByText("Loading…")).toHaveCount(0);
    await noSidewaysScroll(page);
    await shot(page, info, name.toLowerCase());
  }

  // Still signed in after a reload, and in a second tab opened at the same moment.
  const other = await page.context().newPage();
  await Promise.all([page.reload(), other.goto("/orders")]);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(other.getByRole("button", { name: "Sign out" })).toBeVisible();

  // Reloading before the renewed cookie arrives doesn't sign anyone out.
  await page.route("**/api/auth/refresh", async (route) => {
    await route.fetch({ headers: { ...(await route.request().allHeaders()) } });
    await route.abort();
  }, { times: 1 });
  const cookies = await page.context().cookies();
  await page.reload();
  await expect(page.getByText("The server didn't answer")).toBeVisible();
  await page.context().addCookies(cookies);
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  await page.goto("/orders");
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("shipping an order, then correcting its tracking number", async ({ page }, info) => {
  await openOrder(page, info, "Ship");
  await shot(page, info, "order");
  await page.getByRole("button", { name: "Mark as shipped" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tracking number").fill("AWB123");
  await shot(page, info, "ship-dialog");
  await dialog.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".title-row")).toContainText("Shipped");
  await page.getByRole("button", { name: "Change" }).click();
  await dialog.getByLabel("Tracking number").fill("AWB456");
  await dialog.getByRole("button", { name: "Save tracking number" }).click();
  await expect(page.getByText("AWB456")).toBeVisible();
  await page.getByRole("button", { name: "Mark as delivered" }).click();
  await expect(page.locator(".title-row")).toContainText("Delivered");
});

test("cancelling a paid order refunds it, once the stock question is answered", async ({ page }, info) => {
  await openOrder(page, info, "Cancel");
  await page.getByRole("button", { name: "Cancel order" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: /Cancel and refund ₹/ });
  await confirm.click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Yes, they can be sold again").check();
  await shot(page, info, "cancel-dialog");
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("back in stock")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Refunded" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark as shipped" })).toHaveCount(0);
});

test("refunding part of a delivered order", async ({ page }, info) => {
  await openOrder(page, info, "Refund");
  await page.getByRole("button", { name: "Refund", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount in rupees").fill("99999");
  await dialog.getByRole("button", { name: /^Refund/ }).click();
  await expect(dialog.getByRole("alert")).toContainText("You can refund up to");
  await dialog.getByLabel("Amount in rupees").fill("100.50");
  await dialog.getByRole("button", { name: "Refund ₹100.50" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("cell", { name: "₹100.50" })).toBeVisible();
  await page.getByRole("button", { name: "Refund", exact: true }).click();
  await expect(dialog.getByLabel("Amount in rupees")).not.toHaveValue("100.50");
});

test("clearing a payment that was refunded by hand", async ({ page }, info) => {
  await openOrder(page, info, "Resolve");
  await expect(page.getByText("Two payments were taken")).toBeVisible();
  await page.getByRole("button", { name: "Mark as dealt with" }).click();
  await page.getByRole("dialog").getByLabel("What was done?").fill("Refunded in Razorpay, rfnd_123");
  await page.getByRole("dialog").getByRole("button", { name: "Mark as dealt with" }).click();
  await expect(page.getByText("Two payments were taken")).toHaveCount(0);
});

test("finding orders by list, search and page", async ({ page }, info) => {
  await signIn(page, info, "/orders?queue=delivered");
  await page.getByRole("link", { name: "Older" }).click();
  await expect(page.getByText(/Page 2 of/)).toBeVisible();
  await page.getByRole("searchbox").fill("unpaid shopper");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText(/^1 order matching/)).toBeVisible();
  await expect(page.locator("tbody").getByText("Awaiting payment")).toBeVisible();
  await page.getByRole("searchbox").fill("nobody at all");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("No orders match")).toBeVisible();
});

test("editing stock, prices, sizes and images", async ({ page, request }, info) => {
  const slug = info.project.name === "desktop" ? "MOVE V-Neck" : "MOVE Round Neck";
  await signIn(page, info, "/products");
  await page.getByRole("link", { name: slug }).click();
  await expect(page.getByRole("heading", { level: 1, name: slug })).toBeVisible();
  await expect(page.getByLabel("Category")).not.toHaveValue("");
  await noSidewaysScroll(page);
  await shot(page, info, "product");

  await page.getByLabel("White, S", { exact: true }).fill("23");
  await page.getByLabel("White, M", { exact: true }).fill("lots");
  await page.getByRole("button", { name: "Save 1 change" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "whole number" })).toBeVisible();
  await page.getByLabel("White, M", { exact: true }).fill("10");
  await page.getByRole("button", { name: "Save 1 change" }).click();
  await expect(page.getByText("Stock saved")).toBeVisible();

  // Someone else changes the number while it is being edited here.
  await page.getByLabel("White, L", { exact: true }).fill("40");
  const login = await request.post("/api/auth/login", { data: { email: staffEmail(info.project.name), password: PASSWORD } });
  const headers = { Authorization: `Bearer ${(await login.json()).data.accessToken}` };
  const productPath = `/api/admin${new URL(page.url()).pathname}`;
  const { data } = await (await request.get(productPath, { headers })).json();
  const variant = data.variants.find((v: { color: string; size: string }) => v.color === "White" && v.size === "L");
  expect((await request.patch(`${productPath}/variants/${variant.id}`, { headers, data: { stock: 7, expectedStock: variant.stock } })).status()).toBe(200);
  await page.getByRole("button", { name: "Save 1 change" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "White, L" })).toBeVisible();
  await expect(page.getByLabel("White, L", { exact: true })).toHaveValue("7");

  await page.getByRole("button", { name: "Add a colour or size" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Colour").fill("Sage");
  await dialog.getByLabel("S", { exact: true }).check();
  await dialog.getByLabel("M", { exact: true }).check();
  await dialog.getByLabel("Stock for each size").fill("5");
  await shot(page, info, "add-dialog");
  await dialog.getByRole("button", { name: "Add 2 sizes" }).click();
  await expect(page.getByLabel("Sage, M", { exact: true })).toHaveValue("5");

  await page.getByText(/^Show all/).click();
  await page.getByRole("button", { name: "Change price of Sage, M" }).click();
  await dialog.getByLabel("Price in rupees").fill("1590");
  await dialog.getByRole("button", { name: "Save price" }).click();
  await expect(page.getByText(/^1 of 27 have their own price/)).toBeVisible();
  await page.getByRole("button", { name: "Remove Sage, S" }).click();
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByLabel("Sage, S", { exact: true })).toHaveCount(0);

  await page.getByLabel("Price before sale").fill("1990");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Details saved")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Price before sale")).toHaveValue("1990");
  await page.getByLabel("Price before sale").fill("");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Details saved")).toBeVisible();

  await page.getByLabel("Image", { exact: true }).setInputFiles(path.join(__dirname, "../../../../MounveWebsite/public/brand/mounve-logo.png"));
  await page.getByLabel("What it shows").fill("The Mounve logo");
  await page.getByRole("button", { name: "Add image" }).click();
  const image = page.getByRole("img", { name: "The Mounve logo" });
  await expect(image).toBeVisible();
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Delete image: The Mounve logo" }).click();
  await dialog.getByRole("button", { name: "Delete image" }).click();
  await expect(image).toHaveCount(0);
});

test("adding a category and a product, then deleting them", async ({ page }, info) => {
  const name = `Test ${info.project.name}`;
  await signIn(page, info, "/products/categories");
  await page.getByLabel("New category").fill(name);
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByRole("cell", { name, exact: true })).toBeVisible();
  await page.goto("/products/new");
  await page.getByLabel("Name", { exact: true }).fill(`${name} tee`);
  await expect(page.getByLabel("Web name")).toHaveValue(`test-${info.project.name}-tee`);
  await page.getByLabel("Description").fill("A tee that only the tests know about.");
  await page.getByLabel("Price in rupees").fill("1200");
  await page.getByLabel("Category").selectOption({ label: name });
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `${name} tee` })).toBeVisible();
  await page.getByRole("button", { name: "Hide from shop" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Hide from shop" }).click();
  await expect(page.getByRole("button", { name: "Show in shop" })).toBeVisible();
  await page.getByRole("button", { name: "Delete product" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete product" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await page.goto("/products/categories");
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete category" }).click();
  await expect(page.getByRole("cell", { name, exact: true })).toHaveCount(0);
});

test("reading the sales chart by keyboard and as a table", async ({ page }, info) => {
  await signIn(page, info, "/sales");
  await page.getByRole("button", { name: "Last 90 days" }).click();
  const chart = page.getByRole("slider", { name: "Sales by day" });
  await expect(chart).toHaveAttribute("aria-valuemax", "90");
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(chart).toHaveAttribute("aria-valuetext", /₹.*order/);
  await noSidewaysScroll(page);
  await shot(page, info, "sales-90");
  await page.getByText("Show as a table").click();
  await expect(page.getByRole("columnheader", { name: "Day" })).toBeVisible();
});

test("changing delivery charges and GST", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "Settings are shared by the whole shop.");
  await signIn(page, info, "/settings");
  await page.getByLabel("Express, in rupees").fill("249");
  await page.getByRole("button", { name: "Save delivery charges" }).click();
  await expect(page.getByText("Delivery charges saved")).toBeVisible();
  await page.getByLabel("GST rate, in percent").fill("80");
  await page.getByRole("button", { name: "Save GST rate" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "as a percentage" })).toBeVisible();
  await page.getByLabel("GST rate, in percent").fill("12");
  await page.getByRole("button", { name: "Save GST rate" }).click();
  await expect(page.getByText("GST rate saved")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("GST rate, in percent")).toHaveValue("12");
  await expect(page.getByLabel("Express, in rupees")).toHaveValue("249");
});

test("resetting a forgotten password, then changing it", async ({ page }, info) => {
  const email = staffEmail(info.project.name, "password");
  await page.goto("/forgot-password");
  await page.getByLabel("Your staff email").fill("nobody@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("a reset link is on its way")).toBeVisible();

  await page.goto(`/reset-password?token=reset-${info.project.name}`);
  await page.getByLabel("New password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("New password again").fill("Something-else-1");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("don't match")).toBeVisible();
  await page.getByLabel("New password again").fill(PASSWORD);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("Your password has been changed")).toBeVisible();

  await signIn(page, info, "/settings", email);
  await page.getByLabel("Current password").fill(PASSWORD);
  await page.getByLabel("New password", { exact: true }).fill("Changed-again-1");
  await page.getByLabel("New password again").fill("Changed-again-1");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed")).toBeVisible();
  // This device stays signed in.
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});
