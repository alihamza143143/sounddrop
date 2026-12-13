import { defineConfig, devices } from "@playwright/test";

// Smoke test against a running SoundDrop (local preview or the live site):
//   BASE_URL=https://sounddrop.<you>.workers.dev npx playwright test --headed
const baseURL = process.env.BASE_URL ?? "http://localhost:8787";

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium-360",
      use: { ...devices["Pixel 7"], browserName: "chromium", viewport: { width: 360, height: 760 } },
    },
    {
      name: "chromium-1280",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "webkit-iphone-360",
      use: { ...devices["iPhone 13"], viewport: { width: 360, height: 740 } },
    },
    {
      name: "webkit-1280",
      use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 800 } },
    },
  ],
});
