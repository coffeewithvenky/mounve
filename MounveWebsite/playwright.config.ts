import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
// Set E2E_CHANNEL=chrome (or msedge) to use an installed browser instead of `npx playwright install`.
// Must match the base path the app was built with.
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const channel = process.env.E2E_CHANNEL || undefined;

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    // Sample products, whatever .env.local says.
    env: { MOUNVE_API_ORIGIN: "", MOUNVE_DEMO: "true" },
    url: `http://localhost:${PORT}${BASE}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
  ],
});
