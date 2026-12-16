import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import { generateSeo } from "../scripts/generate-seo.mjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const pages = [
  "resume/index.html",
  "contact/index.html",
  "insights/engineering-philosophy.html",
  "projects/gtt-price-calculator.html"
];

function world(loader, referral, referrer, timing, withUmami = true, scriptEvent = "load") {
  const calls = [], aiEvents = [], scripts = [];
  function target() {
    const listeners = new Map();
    return {
      addEventListener(type, fn, options = {}) {
        const entry = { fn, once: !!options.once };
        listeners.set(type, [...(listeners.get(type) || []), entry]);
      },
      dispatchEvent(event) {
        for (const entry of [...(listeners.get(event.type) || [])]) {
          if (entry.once) listeners.set(event.type, listeners.get(event.type).filter(x => x !== entry));
          entry.fn(event);
        }
        return true;
      }
    };
  }
  class InertEvent {
    constructor(type, options = {}) { this.type = type; this.detail = options.detail; }
  }
  const window = target();
  window.addEventListener("ai-referral", event => aiEvents.push(event.detail));
  const plausible = (...args) => {
    calls.push(["plausible", ...args]);
    if (timing === "throws") throw Error("synthetic_plausible_failure");
  };
  if (timing === "immediate" || timing === "throws") window.plausible = plausible;
  if (withUmami) window.umami = { track: (...args) => calls.push(["umami", ...args]) };
  const document = {
    referrer,
    documentElement: { dataset: {} },
    createElement(tag) {
      assert.equal(tag, "script");
      return Object.assign(target(), { dataset: {}, defer: false, src: "" });
    },
    head: { append(script) { scripts.push(script); } }
  };
  const context = vm.createContext({ window, document, URL, Event: InertEvent, CustomEvent: InertEvent });
  vm.runInContext(loader, context);
  if (timing === "throws") assert.throws(() => vm.runInContext(referral, context), /synthetic_plausible_failure/);
  else vm.runInContext(referral, context);
  const beforeLoad = calls.filter(x => x[0] === "plausible").length;
  window.dispatchEvent(new InertEvent("load"));
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, "https://plausible.io/js/script.js");
  assert.equal(scripts[0].defer, true);
  if (timing === "late") window.plausible = plausible;
  scripts[0].dispatchEvent(new InertEvent(scriptEvent));
  const afterScriptEvent = JSON.parse(JSON.stringify(calls.filter(x => x[0] === "plausible")));
  window.dispatchEvent(new InertEvent("load"));
  scripts[0].dispatchEvent(new InertEvent(scriptEvent));
  // Extra first-party readiness signals must not duplicate forwarding.
  window.dispatchEvent(new InertEvent("plausible-ready"));
  window.dispatchEvent(new InertEvent("plausible-ready"));
  assert.equal(scripts.length, 1);
  return JSON.parse(JSON.stringify({ dataset: document.documentElement.dataset, calls, aiEvents, beforeLoad, afterScriptEvent }));
}

test("actual generated loader preserves AI-referral payload and forwards once across readiness timing", async () => {
  const root = await mkdtemp(join(tmpdir(), "ai-referral-regression-"));
  try {
    for (const path of ["seo.config.json", ...pages]) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), await readFile(join(repo, path)));
    }
    await generateSeo(root, join(root, "seo.config.json"));
    const referral = await readFile(join(repo, "assets/js/ai-referral-analytics.js"), "utf8");
    let loader;
    for (const path of pages) {
      const html = await readFile(join(root, path), "utf8");
      const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
      const found = scripts.filter(x => !/\bsrc\s*=/.test(x[1]) && x[2].includes('analytics.src = "https://plausible.io/js/script.js";'));
      const include = scripts.filter(x => /src="\/assets\/js\/ai-referral-analytics\.js"/.test(x[1]));
      assert.equal(found.length, 1);
      assert.equal(include.length, 1);
      assert.match(include[0][1], /\bdefer\b/);
      if (loader === undefined) loader = found[0][2];
      assert.equal(found[0][2], loader);
    }
    function check(referrer, source, timing, umami = true, scriptEvent = "load") {
      const result = world(loader, referral, referrer, timing, umami, scriptEvent);
      const plausible = result.calls.filter(x => x[0] === "plausible");
      const expectedForward = !!source && ["immediate", "late", "throws"].includes(timing);
      const expectedAfterScript = !!source && (
        ["immediate", "throws"].includes(timing) || (timing === "late" && scriptEvent === "load")
      );
      assert.deepEqual(result.dataset, source ? { aiReferral: source } : {});
      assert.deepEqual(result.aiEvents, source ? [{ source }] : []);
      assert.deepEqual(result.calls.filter(x => x[0] === "umami"), source && umami ? [["umami", "AI referral", { source }]] : []);
      assert.deepEqual(result.afterScriptEvent, expectedAfterScript ? [["plausible", "AI referral", { props: { source } }]] : []);
      assert.deepEqual(plausible, expectedForward ? [["plausible", "AI referral", { props: { source } }]] : []);
      assert.equal(result.beforeLoad, source && ["immediate", "throws"].includes(timing) ? 1 : 0);
    }
    for (const [domain, source] of [
      ["chatgpt.com", "chatgpt"], ["perplexity.ai", "perplexity"],
      ["claude.ai", "claude"], ["copilot.microsoft.com", "copilot"],
      ["gemini.google.com", "gemini"]
    ]) {
      check("https://" + domain + "/fixture", source, "immediate");
      check("https://" + domain + "/fixture", source, "late");
      check("https://docs." + domain + "/fixture", source, "late");
    }
    check("https://CHATGPT.COM/fixture", "chatgpt", "immediate");
    for (const referrer of ["", "not a URL", "https://example.com/", "https://chatgpt.com.evil.example/"]) {
      check(referrer, null, "immediate");
    }
    check("https://chatgpt.com/", "chatgpt", "absent");
    check("https://chatgpt.com/", "chatgpt", "absent", true, "error");
    check("https://chatgpt.com/", "chatgpt", "late", true, "error");
    check("https://chatgpt.com/", "chatgpt", "throws");
    check("https://chatgpt.com/", "chatgpt", "immediate", false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
