import { defineConfig, devices } from "@playwright/test";

// The shop against the real API, on its own database, with a stand-in for Razorpay.
// Needs `docker compose up -d` and `npm ci` in ../MounveBackend. Not at the same time as the admin's tests.
const channel = process.env.E2E_CHANNEL || undefined;
const PORT = 3102;
const API_ORIGIN = "http://127.0.0.1:4100";
const SHOP_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e-shop",
  timeout: 45_000,
  fullyParallel: true,
  workers: 4,
  reporter: [["list"]],
  use: { baseURL: SHOP_URL, trace: "retain-on-failure" },
  webServer: [
    {
      command: "npx tsx e2e/backend.ts",
      cwd: "../MounveBackend/apps/admin",
      url: `${API_ORIGIN}/api/health`,
      env: {
        DATABASE_URL: "postgresql://mounve:mounve@127.0.0.1:5442/mounve_e2e",
        REDIS_URL: "redis://127.0.0.1:6389/9",
        ADMIN_URL: "http://localhost:3101",
        API_PUBLIC_URL: "http://localhost:3101",
      },
      timeout: 60_000,
    },
    {
      // The database is new each time, so a catalogue cached by the last run has product ids that no longer exist.
      command: `node -e "fs.rmSync('.next/cache/fetch-cache', { recursive: true, force: true })" && npm run build && npm run start -- -p ${PORT}`,
      url: SHOP_URL,
      env: {
        MOUNVE_API_ORIGIN: API_ORIGIN,
        STOREFRONT_API_KEY: "e2e-storefront-key",
        MOUNVE_DEMO: "",
        NEXT_PUBLIC_BASE_PATH: "",
      },
      timeout: 180_000,
    },
  ],
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
  ],
});
