import { defineConfig, devices } from "@playwright/test";
import { E2E_PORT, E2E_URL, serverEnv } from "./e2e/env";

/**
 * Browser tests: they build the app for production, start it on port 3100 against its own
 * freshly seeded database (staynoova_e2e) and drive it in Chromium.
 *   npm run test:e2e        run them
 *   npm run test:e2e:ui     watch/debug them in Playwright's UI
 */
export default defineConfig({
  testDir: "e2e",
  // The tests share one database and some of them change it, so they run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: E2E_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"], testIgnore: /mobile\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, dependencies: ["setup"], testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: {
    command: `npx tsx e2e/prepare-db.ts && npx next build && npx next start -p ${E2E_PORT}`,
    url: `${E2E_URL}/api/health`,
    env: serverEnv,
    reuseExistingServer: false,
    timeout: 600_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
