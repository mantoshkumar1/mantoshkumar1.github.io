import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const auditInputs = [
  "index.html",
  "projects/index.html",
  "insights/index.html",
  "insights/engineering-philosophy.html",
  "insights/why-does-this-still-require-me.html",
  "insights/release-reports-as-operational-history.html",
  "insights/complexity-changes-address.html",
  "insights/blockchain-without-a-master-branch.html",
  "insights/ownership-before-escalation.html",
  "insights/message-bus-between-ai-agents.html",
  "insights/make-the-banks-deterministic.html",
  "insights/tests-are-the-cheapest-check.html",
  "experience/index.html",
  "resume/index.html",
  "contact/index.html",
  "newsletter/index.html",
  "accessibility/index.html",
  "projects/engineering-knowledge-system.html",
  "projects/photosahi.html",
  "projects/workflow-automation-toolkit.html",
  "projects/gtt-price-calculator.html",
  "projects/validation-platform-optical-networking.html",
  "projects/legacy-validation-framework-migration.html",
  "projects/dogbuild.html",
  "insights/ai-can-write-the-change-who-controls-the-release.html",
  "404.html",
  "assets/css/style.css",
  "assets/js/main.js",
  "favicon.svg",
  "favicon.ico",
  "assets/seo/social-default.jpg",
  "apple-touch-icon.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "site.webmanifest",
  "sitemap.xml",
  "knowledge/projects/validation-platform-optical-networking.md",
  "scripts/audit-site.mjs"
];
const expectedDiagnostic =
  "index.html: preserve exact approved public targeting; no additional UAE residence or authorization claims\n";
const previousDescription =
  "Staff Software Engineer Mantosh Kumar builds platforms, automation, backend systems, and operational intelligence. Actively targeting Staff/Principal roles in Dubai/Abu Dhabi, available to relocate to the UAE.";
const sourceHomepage = readFileSync(path.join(root, "index.html"), "utf8");
const config = JSON.parse(readFileSync(path.join(root, "seo.config.json"), "utf8"));
const approvedCurrentDescription = config.pages["/"].description;

function makeFixture() {
  const fixture = mkdtempSync(path.join(tmpdir(), "site-audit-regression-"));
  try {
    for (const relativePath of auditInputs) {
      const destination = path.join(fixture, relativePath);
      mkdirSync(path.dirname(destination), { recursive: true });
      cpSync(path.join(root, relativePath), destination);
    }
  } catch (error) {
    rmSync(fixture, { recursive: true, force: true });
    throw error;
  }
  return fixture;
}

function runAudit(fixture) {
  return spawnSync(process.execPath, [path.join(fixture, "scripts/audit-site.mjs")], {
    cwd: fixture,
    encoding: "utf8"
  });
}

function replaceFirst(input, before, after) {
  const index = input.indexOf(before);
  assert.notEqual(index, -1, "The exact source mutation anchor must exist");
  return input.slice(0, index) + after + input.slice(index + before.length);
}

function countOccurrences(input, literal) {
  return input.split(literal).length - 1;
}

test("real audit passes in an isolated copy of the exact source inputs", () => {
  const trackedBytesBefore = readFileSync(path.join(root, "index.html"));
  assert.ok(approvedCurrentDescription, "seo.config.json must independently provide the current homepage description");
  assert.equal(countOccurrences(sourceHomepage, approvedCurrentDescription), 4,
    "the public homepage must contain the independently sourced current description four times");
  const fixture = makeFixture();
  try {
    const result = runAudit(fixture);
    assert.equal(result.error, undefined, result.error && result.error.message);
    assert.equal(result.status, 0, String(result.stdout) + String(result.stderr));
    assert.equal(result.stdout, "SEO audit passed for 25 indexable pages.\n");
    assert.equal(result.stderr, "");
    assert.deepEqual(readFileSync(path.join(root, "index.html")), trackedBytesBefore,
      "the positive control must not mutate the tracked homepage");
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

const negativeCases = [
  ["wrong approved description", (html) =>
    replaceFirst(html, approvedCurrentDescription, previousDescription)],
  ["missing approved description", (html) =>
    replaceFirst(html, approvedCurrentDescription, "Mantosh Kumar")],
  ["extra approved description", (html) =>
    replaceFirst(html, "</body>", "<!-- " + approvedCurrentDescription + " -->\n</body>")],
  ["unsupported location claim", (html) =>
    replaceFirst(html, "</body>", "<!-- Based in Dubai -->\n</body>")]
];

for (const [name, mutate] of negativeCases) {
  test("real audit rejects the original " + name + " mutation with the exact diagnostic", () => {
    const trackedBytesBefore = readFileSync(path.join(root, "index.html"));
    const fixture = makeFixture();
    try {
      const copiedIndex = path.join(fixture, "index.html");
      const original = readFileSync(copiedIndex, "utf8");
      writeFileSync(copiedIndex, mutate(original));
      const result = runAudit(fixture);
      assert.equal(result.error, undefined, result.error && result.error.message);
      assert.equal(result.status, 1, String(result.stdout) + String(result.stderr));
      assert.equal(result.stdout, "");
      assert.equal(result.stderr, expectedDiagnostic);
      assert.deepEqual(readFileSync(path.join(root, "index.html")), trackedBytesBefore,
        "negative controls must never mutate the tracked homepage");
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
}

