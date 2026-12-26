import { defineConfig, devices } from "@playwright/test";
import { ADMIN_PORT, API_PORT, REDIS_URL, databaseUrl } from "./e2e/ports";

// Needs `docker compose up -d`. Set E2E_CHANNEL=msedge or chrome to use an installed browser.
const channel = process.env.E2E_CHANNEL || undefined;
const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
const ADMIN_URL = `http://localhost:${ADMIN_PORT}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  reporter: [["list"]],
  use: { baseURL: ADMIN_URL, trace: "retain-on-failure" },
  webServer: [
    {
      // The real API on its own database, with a stand-in for Razorpay.
      command: "npx tsx e2e/backend.ts",
      url: `${API_ORIGIN}/api/health`,
      env: { DATABASE_URL: databaseUrl, REDIS_URL, ADMIN_URL, API_PUBLIC_URL: ADMIN_URL },
      timeout: 60_000,
    },
    {
      command: `npm run build && npx next start --port ${ADMIN_PORT}`,
      url: `${ADMIN_URL}/sign-in`,
      env: { API_ORIGIN },
      timeout: 120_000,
    },
  ],
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
  ],
});
