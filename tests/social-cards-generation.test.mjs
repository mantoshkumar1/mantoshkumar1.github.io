import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { auditSocialCards } from "../scripts/audit-social-cards.mjs";
import { generateSocialCards, getEligibleSocialEntries, getSocialCardImagePath, launchChromium, readJpegDimensions, renderSocialCard } from "../scripts/generate-social-cards.mjs";
import { loadEntries } from "../scripts/generate-seo.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DIST = resolve(process.env.SITE_ROOT || join(ROOT, "dist"));
const CONFIG = join(ROOT, "seo.config.json");

test("only public project and Insight routes receive generated cards", () => {
  const entries = [
    { route: "/projects/example.html", page: { kind: "project" } },
    { route: "/insights/example.html", page: { kind: "article" } },
    { route: "/privacy/", page: { kind: "utility" } },
    { route: "/projects/hidden.html", page: { kind: "project", noindex: true } },
    { route: "/insights/hidden.html", page: { kind: "article", noindex: true } },
  ];
  assert.deepEqual(
    getEligibleSocialEntries(entries).map(({ route }) => route),
    ["/projects/example.html", "/insights/example.html"]
  );
});

test("page-specific social cards are complete, readable, deterministic and correctly wired", async () => {
  const { entries } = await loadEntries(DIST, CONFIG);
  const eligible = getEligibleSocialEntries(entries);
  assert.ok(eligible.length > 0, "Canonical metadata must identify public projects and Insights.");
  const routes = eligible.map(({ route }) => route);
  assert.equal(new Set(routes).size, routes.length, "Every eligible canonical route must be unique.");
  const original = new Map();
  for (const route of routes) {
    const path = join(DIST, getSocialCardImagePath(route).replace(/^\/+/, ""));
    original.set(route, await readFile(path));
  }
  const generated = await generateSocialCards(DIST, CONFIG);
  assert.deepEqual([...generated.keys()].sort(), [...routes].sort(), "Every eligible route must receive one image mapping.");
  let aggregate = 0;
  for (const [route, imagePath] of generated) {
    assert.equal(imagePath, getSocialCardImagePath(route));
    const bytes = await readFile(join(DIST, imagePath.replace(/^\/+/, "")));
    assert.deepEqual(bytes, original.get(route), route + ": same Chromium and inputs must yield identical JPEG bytes.");
    const dimensions = readJpegDimensions(bytes);
    assert.deepEqual(dimensions, { width: 1200, height: 630 });
    assert.ok(bytes.length > 0 && bytes.length <= 180 * 1024, route + ": image must remain within the 180 KiB budget.");
    aggregate += bytes.length;
  }
  assert.ok(aggregate <= 1024 * 1024, "All generated cards must remain within the 1 MiB aggregate budget.");
  await auditSocialCards(DIST, CONFIG);
});

test("missing Chromium fails clearly without attempting an implicit browser install", async () => {
  const unavailableChromium = {
    launch: async () => { throw new Error("Executable does not exist at the configured browser path."); }
  };
  await assert.rejects(
    () => launchChromium(unavailableChromium),
    (error) => /requires an installed Chromium browser/.test(error.message) &&
      /npx playwright install chromium/.test(error.message) &&
      error.cause?.message.includes("Executable does not exist")
  );
});

test("a long title shrinks to fit the readable three-line card area", async () => {
  const { chromium } = await import("@playwright/test");
  const { config, entries } = await loadEntries(DIST, CONFIG);
  const entry = getEligibleSocialEntries(entries)[0];
  const browser = await launchChromium(chromium);
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1, viewport: { width: 1200, height: 630 } });
    const phrase = "Clear engineering decisions help visitors understand each project";
    const rendered = await renderSocialCard(page, config.site, {
      ...entry,
      page: { ...entry.page, title: phrase + " — " + phrase },
    });
    assert.equal(rendered.fit.fit, true);
    assert.ok(rendered.fit.fontSize >= 42 && rendered.fit.fontSize < 70);
    assert.deepEqual(readJpegDimensions(rendered.bytes), { width: 1200, height: 630 });
  } finally {
    await browser.close();
  }
});
