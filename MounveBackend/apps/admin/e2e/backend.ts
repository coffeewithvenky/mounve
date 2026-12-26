// Starts the real API for the admin and storefront browser tests: a fresh database, sample orders and a stand-in Razorpay.
import { execSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { hash } from "bcryptjs";
import { PrismaClient, prisma, type Prisma } from "@mounve/db";
import { createClient } from "redis";
import { API_PORT, PASSWORD, PAYMENTS_PORT, REDIS_URL, databaseUrl, staffEmail } from "./ports";

const root = path.resolve(__dirname, "../../..");
const env = { ...process.env, DATABASE_URL: databaseUrl };

async function freshDatabase() {
  const url = new URL(databaseUrl);
  const name = url.pathname.slice(1);
  if (!name.endsWith("_e2e")) throw new Error("The browser tests only use a database ending in _e2e");
  url.pathname = "/postgres";
  const server = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await server.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  await server.$disconnect();
  execSync("npx prisma migrate deploy", { cwd: path.join(root, "packages/db"), env, stdio: "pipe" });
  execSync("npx tsx src/scripts/seed-dev.ts", { cwd: path.join(root, "apps/api"), env, stdio: "pipe" });
  // The tests sign in more often than the limit on sign-in attempts allows, so clear the count.
  const redis = createClient({ url: REDIS_URL });
  await redis.connect();
  await redis.flushDb();
  setInterval(() => void redis.flushDb(), 5000);
}

let sequence = 0;

async function order(contactName: string, change: Partial<Prisma.OrderUncheckedCreateInput> = {}, daysAgo = 0) {
  const n = ++sequence;
  const variants = await prisma.productVariant.findMany({ include: { product: true }, orderBy: { sku: "asc" } });
  const variant = variants[(n * 7) % variants.length]!;
  const quantity = 1 + (n % 2);
  const subtotal = 1490 * quantity;
  const shippingCost = quantity === 1 ? 99 : 0;
  const total = subtotal + shippingCost;
  await prisma.order.create({
    data: {
      orderNumber: `MV-${String(10000 + n)}`,
      createdAt: new Date(Date.now() - daysAgo * 86_400_000 - n * 60_000),
      contactName,
      contactEmail: `${contactName.toLowerCase().replace(/\W+/g, ".")}@example.com`,
      contactPhone: "9999999999",
      shippingAddress: { create: { name: contactName, phone: "9999999999", line1: "12 Test Road", city: "Hyderabad", state: "Telangana", postalCode: "500001", country: "IN" } },
      status: "PROCESSING",
      paymentStatus: "PAID",
      razorpayOrderId: `order_e2e${n}`,
      razorpayPaymentId: `pay_e2e${n}`,
      subtotal,
      shippingCost,
      tax: Math.round((total * 100) / 21) / 100,
      total,
      items: {
        create: [
          {
            productId: variant.productId,
            variantId: variant.id,
            productName: variant.product.name,
            productImage: "",
            size: variant.size,
            color: variant.color,
            quantity,
            unitPrice: 1490,
            total: subtotal,
          },
        ],
      },
      ...change,
    } as Prisma.OrderUncheckedCreateInput,
  });
}

async function sampleData() {
  for (const project of ["desktop", "mobile"]) {
    for (const email of [staffEmail(project), staffEmail(project, "signout")]) {
      await prisma.user.create({ data: { email, name: "Priya Shah", role: "ADMIN", passwordHash: await hash(PASSWORD, 4) } });
    }
    // As if they had asked for a reset email.
    const forgetful = await prisma.user.create({
      data: { email: staffEmail(project, "password"), name: "Priya Shah", role: "ADMIN", passwordHash: await hash("Forgotten-1", 4) },
    });
    const token = createHash("sha256").update(`reset-${project}`).digest("hex");
    await prisma.passwordReset.create({ data: { userId: forgetful.id, token, expiresAt: new Date(Date.now() + 3_600_000) } });
    await order(`Ship ${project}`);
    await order(`Cancel ${project}`);
    await order(`Refund ${project}`, { status: "DELIVERED", trackingNumber: "AWB0001" });
    await order(`Resolve ${project}`, { status: "CANCELLED", refundNeeded: true, paymentIssue: "Two payments were taken" });
  }
  await order("Unpaid shopper", { status: "PENDING", paymentStatus: "PENDING", razorpayPaymentId: null });
  // Nearly two months of past sales, for the chart and for more than one page of orders.
  for (let day = 1; day <= 55; day++) if (day % 6) await order("Past shopper", { status: "DELIVERED" }, day);
  const [first, second] = await prisma.productVariant.findMany({ where: { size: "M", color: "Beige" } });
  await prisma.productVariant.update({ where: { id: first!.id }, data: { stock: 0 } });
  await prisma.productVariant.update({ where: { id: second!.id }, data: { stock: 2 } });
}

/**
 * Answers the few Razorpay calls the API makes. Every refund succeeds at once.
 * The storefront's tests pay with "pay_" + the Razorpay order id. Ending it in "_slow" leaves the
 * payment authorised, to be captured later by a webhook.
 */
function fakeRazorpay() {
  http
    .createServer((req, res) => {
      let text = "";
      req.on("data", (chunk) => (text += chunk));
      req.on("end", async () => {
        const url = req.url ?? "";
        const paymentId = /payments\/(\w+)/.exec(url)?.[1];
        const orderId = /orders\/(\w+)\/payments/.exec(url)?.[1];
        const shopOrderId = /^pay_(order_shop\d+)/.exec(paymentId ?? "")?.[1];
        const found = await prisma.order.findFirst({
          where: shopOrderId || !paymentId ? { razorpayOrderId: shopOrderId ?? orderId ?? "" } : { razorpayPaymentId: paymentId },
        });
        let body: object = { items: [] };
        if (req.method === "POST" && url.endsWith("/refund")) {
          const { amount, notes } = JSON.parse(text);
          body = { id: `rfnd_e2e${++sequence}`, status: "processed", amount, notes };
        } else if (req.method === "POST" && url.endsWith("/orders")) {
          body = { id: `order_shop${++sequence}`, status: "created" };
        } else if (paymentId && !url.endsWith("/refunds")) {
          body = { id: paymentId, order_id: found?.razorpayOrderId, status: paymentId.endsWith("_slow") ? "authorized" : "captured", amount: Math.round(Number(found?.total) * 100), currency: "INR" };
        }
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
      });
    })
    .listen(PAYMENTS_PORT, "127.0.0.1");
}

async function main() {
  await freshDatabase();
  await sampleData();
  fakeRazorpay();
  const api = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: path.join(root, "apps/api"),
    stdio: "inherit",
    env: {
      ...env,
      NODE_ENV: "development",
      TZ: "Asia/Kolkata",
      PORT: String(API_PORT),
      UPLOAD_DIR: "./uploads/.e2e-tmp",
      JWT_SECRET: "e2e-jwt-secret",
      JWT_REFRESH_SECRET: "e2e-refresh-secret",
      STOREFRONT_API_KEY: "e2e-storefront-key",
      ORDER_TOKEN_SECRET: "e2e-order-secret",
      RAZORPAY_KEY_ID: "rzp_test_e2e",
      RAZORPAY_KEY_SECRET: "e2e-razorpay-secret",
      RAZORPAY_WEBHOOK_SECRET: "e2e-webhook-secret",
      RAZORPAY_HOST_URL: `http://127.0.0.1:${PAYMENTS_PORT}`,
      // Never reaches a real mailbox or courier, whatever this shell has set.
      RESEND_API_KEY: "",
      SHIPROCKET_EMAIL: "",
      SHIPROCKET_PASSWORD: "",
      STORE_URL: "http://localhost:3000",
    },
  });
  const stop = () => {
    api.kill();
    process.exit();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  api.on("exit", (code) => process.exit(code ?? 1));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
