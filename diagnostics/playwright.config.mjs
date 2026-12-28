import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

const outputDir = resolve(process.env.WEBKIT_DIAGNOSTIC_OUTPUT_DIR || "diagnostics/results/local");

export default defineConfig({
  testDir: "diagnostics",
  testMatch: "webkit-actionability.spec.mjs",
  outputDir,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 2,
  reporter: "line",
  use: {
    baseURL: "http://127.0.0.1:4173",
    actionTimeout: 5_000,
    navigationTimeout: 10_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
    reducedMotion: "reduce",
    launchArgs: ["--disable-gpu"]
  },
  expect: { timeout: 5_000 },
  webServer: {
    command: "npm run build && python3 -m http.server 4173 --bind 127.0.0.1 --directory dist",
    url: "http://127.0.0.1:4173/",
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: "ignore",
    stderr: "ignore"
  },
  projects: [
    {
      name: "desktop-webkit",
      use: { ...devices["Desktop Safari"] }
    },
    {
      name: "mobile-chromium",
      use: { ...devices["iPhone 13"], browserName: "chromium" }
    }
  ]
});
