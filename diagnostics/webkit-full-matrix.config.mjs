import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import rootConfig from "../playwright.config.mjs";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const outputDir = resolve(
  repoRoot,
  process.env.WEBKIT_FULL_MATRIX_OUTPUT_DIR || "diagnostics/results/full-matrix/test-results"
);
const standardWrapper = "**/diagnostics/webkit-full-matrix-standard.spec.mjs";
const criticalWrapper = "**/diagnostics/webkit-full-matrix-critical.spec.mjs";

export default defineConfig({
  ...rootConfig,
  testDir: repoRoot,
  outputDir,
  projects: rootConfig.projects.map((project) => ({
    ...project,
    testMatch: project.name.endsWith("-critical") ? criticalWrapper : standardWrapper
  })),
  webServer: {
    ...rootConfig.webServer,
    cwd: repoRoot,
    reuseExistingServer: false
  }
});
