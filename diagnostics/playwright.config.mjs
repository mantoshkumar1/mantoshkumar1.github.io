import { defineConfig, devices } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const configDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(configDir, "..");
const configuredOutputDir = process.env.WEBKIT_DIAGNOSTIC_OUTPUT_DIR || "diagnostics/results/local";
const outputDir = resolve(repoRoot, configuredOutputDir);

export default defineConfig({
  testDir: repoRoot,
  testMatch: "diagnostics/webkit-actionability.spec.mjs",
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
    cwd: repoRoot,
    url: "http://127.0.0.1:4173/",
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: "pipe",
    stderr: "pipe"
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
