import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/** Buying from the real API. Only Razorpay is a stand-in: its window here is two plain buttons. */

const API = "http://127.0.0.1:4100";

async function standInRazorpay(page: Page, { slow = false } = {}) {
  await page.exposeFunction("signPayment", (orderId: string, paymentId: string) =>
    createHmac("sha256", "e2e-razorpay-secret").update(`${orderId}|${paymentId}`).digest("hex"),
  );
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.Razorpay = class {
        constructor(options) { this.options = options; }
        open() {
          const box = document.createElement("div");
          box.id = "razorpay";
          box.dataset.order = this.options.order_id;
          box.dataset.amount = this.options.amount;
          box.style = "position:fixed;inset:0;z-index:9999;background:#fff";
          box.innerHTML = "<button>Approve payment</button><button>Close window</button>";
          const [approve, close] = box.children;
          approve.onclick = async () => {
            const payment = "pay_" + this.options.order_id + "${slow ? "_slow" : ""}";
            const signature = await window.signPayment(this.options.order_id, payment);
            box.remove();
            this.options.handler({ razorpay_order_id: this.options.order_id, razorpay_payment_id: payment, razorpay_signature: signature });
          };
          close.onclick = () => { box.remove(); this.options.modal.ondismiss(); };
          document.body.append(box);
        }
      };`,
    }),
  );
}

async function addToBag(page: Page, colour: string, size = "M") {
  await page.goto(`/products/move?neck=V-Neck&colour=${encodeURIComponent(colour)}&size=${size}`);
  await page.getByRole("button", { name: "Add to bag" }).click();
  await expect(page.getByRole("dialog", { name: /Your bag/ })).toBeVisible();
}

async function fillDetails(page: Page) {
  await page.getByLabel("Full name").fill("Asha Rao");
  await page.getByLabel("Email").fill("asha@example.com");
  await page.getByLabel("Phone").fill("9876543210");
  await page.getByLabel("House number and street").fill("12 Lake Road");
  await page.getByLabel("Town or city").fill("Hyderabad");
  await page.getByLabel("PIN code").fill("500001");
  await page.getByLabel("State", { exact: true }).selectOption("Telangana");
}

/** Saves a picture of each step when E2E_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  const folder = process.env.E2E_SHOTS;
  if (folder) await page.screenshot({ path: `${folder}/${test.info().project.name}-${name}.png`, fullPage: true });
}

const payButton = (page: Page) => page.getByRole("button", { name: /^Pay/ });

test("buys a tee, from the product page to the order page", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await standInRazorpay(page);
  await addToBag(page, "Black");
  await page.getByRole("dialog", { name: /Your bag/ }).getByRole("link", { name: "Checkout" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();
  await expect(page.getByText("Includes GST of ₹")).toBeVisible();
  await expect(payButton(page)).toHaveText("Pay ₹1,589");

  await payButton(page).click();
  await expect(page.getByLabel("Full name")).toBeFocused();
  await expect(page.getByText("Enter your 6-digit PIN code.")).toBeVisible();
  await shot(page, "checkout-errors");
  await expect(page.locator("#razorpay")).toHaveCount(0);

  await fillDetails(page);
  await page.getByRole("radio", { name: /Express delivery/ }).check();
  await expect(payButton(page)).toHaveText("Pay ₹1,689");
  await shot(page, "checkout");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await payButton(page).click();
  await expect(page.locator("#razorpay")).toHaveAttribute("data-amount", "168900");
  await page.getByRole("button", { name: "Approve payment" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Thank you for your order" })).toBeVisible();
  await expect(page).toHaveURL(/\/order\/.+/);
  await expect(page.getByText("12 Lake Road")).toBeVisible();
  await shot(page, "order");
  await expect(page.getByText("₹1,689")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.goto("/cart");
  await expect(page.getByText("Your bag is empty.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("keeps the bag when the payment window is closed, and reopens the same payment", async ({ page }) => {
  await standInRazorpay(page);
  await addToBag(page, "White");
  await page.goto("/checkout");
  await fillDetails(page);
  await payButton(page).click();
  const first = await page.locator("#razorpay").getAttribute("data-order");
  await page.getByRole("button", { name: "Close window" }).click();
  await expect(page.getByText("Payment wasn't completed.")).toBeVisible();
  await payButton(page).click();
  await expect(page.locator("#razorpay")).toHaveAttribute("data-order", first!);
  await page.getByRole("button", { name: "Approve payment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Thank you for your order" })).toBeVisible();
});

test("shows a changed total instead of charging it", async ({ page, context }) => {
  await standInRazorpay(page);
  await addToBag(page, "Brown");
  await page.goto("/checkout");
  await fillDetails(page);
  await expect(payButton(page)).toHaveText("Pay ₹1,589");

  const otherTab = await context.newPage();
  await addToBag(otherTab, "Brown", "L");
  await payButton(page).click();
  await expect(page.getByText("The total has changed. Please check it before paying.")).toBeVisible();
  await expect(page.locator("#razorpay")).toHaveCount(0);
  await expect(payButton(page)).not.toHaveText("Pay ₹1,589");
  const total = await payButton(page).innerText();
  await payButton(page).click();
  const amount = Number(total.replace(/\D/g, "")) * 100;
  await expect(page.locator("#razorpay")).toHaveAttribute("data-amount", String(amount));
});

test("waits for a slow payment and updates by itself once Razorpay confirms it", async ({ page, request }) => {
  await standInRazorpay(page, { slow: true });
  await addToBag(page, "Rose Pink");
  await page.goto("/checkout");
  await fillDetails(page);
  await payButton(page).click();
  const box = page.locator("#razorpay");
  const orderId = (await box.getAttribute("data-order"))!;
  const amount = Number(await box.getAttribute("data-amount"));
  await page.getByRole("button", { name: "Approve payment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Confirming your payment" })).toBeVisible();
  await shot(page, "confirming");

  const event = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: `pay_${orderId}`, order_id: orderId, status: "captured", amount, currency: "INR" } } },
  });
  const sent = await request.post(`${API}/api/webhooks/razorpay`, {
    data: Buffer.from(event),
    headers: {
      "content-type": "application/json",
      "x-razorpay-event-id": `evt_${orderId}`,
      "x-razorpay-signature": createHmac("sha256", "e2e-webhook-secret").update(event).digest("hex"),
    },
  });
  expect(sent.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Thank you for your order" })).toBeVisible({ timeout: 15_000 });
});

test("never sends the bag's secret or the API key to the browser", async ({ page, context }) => {
  await standInRazorpay(page);
  // Capture server actions before navigation can discard their response bodies.
  const actions: string[] = [];
  await page.route(/^http:\/\/localhost:\d+\//, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    actions.push(await response.text());
    await route.fulfill({ response });
  });
  const bodies: Promise<string>[] = [];
  page.on("requestfinished", (request) => {
    if (request.method() === "POST" || !request.url().startsWith("http://localhost") || request.url().includes("/_next/image")) return;
    const read = async () => (await request.response())!.text();
    bodies.push(read().catch(() => ""));
  });
  const settle = () => Promise.all(bodies);
  await addToBag(page, "Black", "S");
  await settle();
  await page.goto("/cart");
  await expect(page.getByRole("button", { name: /Remove MOVE/ })).toBeVisible();
  await settle();
  await page.goto("/checkout");
  await expect(payButton(page)).toBeEnabled();
  const cookie = (await context.cookies()).find((c) => c.name === "mounve_cart")!;
  expect(cookie.httpOnly).toBe(true);
  const read = await settle();
  // Reading the bag, adding to it and pricing it were all seen.
  expect(actions.filter(Boolean).length).toBeGreaterThanOrEqual(4);
  const all = [...actions, ...read].join("\n");
  expect(all).not.toContain(cookie.value);
  expect(all).not.toContain("e2e-storefront-key");
});

test("an unknown order address shows the not-found page", async ({ page }) => {
  const response = await page.goto("/order/not-a-real-order");
  expect(response!.status()).toBe(404);
});
