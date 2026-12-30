import assert from "node:assert/strict";
import { mkdtemp, mkdir, cp, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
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

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      listeners.set(type, [...(listeners.get(type) || []), fn]);
    },
    dispatchEvent(event) {
      for (const fn of listeners.get(event.type) || []) fn(event);
      return true;
    }
  };
}

function inlineScript(html, needle) {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const match = scripts.find(([, attrs, code]) => !/\bsrc\s*=/.test(attrs) && code.includes(needle));
  assert.ok(match, "expected actual inline page wiring");
  return match[2];
}

test("conversion helper allowlists properties and drains at most four pending records once", async () => {
  const helper = await readFile(join(repo, "assets/js/site-conversion-analytics.js"), "utf8");
  const listeners = eventTarget();
  const timers = new Map();
  let nextTimer = 0;
  const window = Object.assign(listeners, {
    setTimeout(fn, delay) {
      const id = ++nextTimer;
      timers.set(id, { fn, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); }
  });
  const context = vm.createContext({ window });
  vm.runInContext(helper, context);
  const api = window.SiteConversionAnalytics;
  const calls = [];

  api.resumeAction("view");
  api.contactAction("email_open");
  api.contactAction("copy_email", "success");
  api.contactAction("copy_email", "failed");
  api.resumeAction("download");
  assert.equal(timers.size, 4);

  window.plausible = (...args) => calls.push(JSON.parse(JSON.stringify(args)));
  window.dispatchEvent({ type: "plausible-ready" });
  window.dispatchEvent({ type: "plausible-ready" });
  assert.deepEqual(calls, [
    ["resume_action", { props: { action: "view", format: "pdf", page_group: "resume" } }],
    ["contact_action", { props: { action: "email_open", page_group: "contact" } }],
    ["contact_action", { props: { action: "copy_email", page_group: "contact", result: "success" } }],
    ["contact_action", { props: { action: "copy_email", page_group: "contact", result: "failed" } }]
  ]);
  assert.equal(timers.size, 0);

  const expiredListeners = eventTarget();
  const expiredTimers = new Map();
  let expiredId = 0;
  const expiredWindow = Object.assign(expiredListeners, {
    setTimeout(fn, delay) {
      const id = ++expiredId;
      expiredTimers.set(id, { fn, delay });
      return id;
    },
    clearTimeout(id) { expiredTimers.delete(id); }
  });
  vm.runInContext(helper, vm.createContext({ window: expiredWindow }));
  expiredWindow.SiteConversionAnalytics.resumeAction("view");
  const [timer] = expiredTimers.values();
  assert.equal(timer.delay, 2000);
  timer.fn();
  const expiredCalls = [];
  expiredWindow.plausible = (...args) => expiredCalls.push(args);
  expiredWindow.dispatchEvent({ type: "plausible-ready" });
  assert.deepEqual(expiredCalls, []);
});

test("conversion helper immediately forwards valid actions and rejects invalid inputs with an available callback", async () => {
  const helper = await readFile(join(repo, "assets/js/site-conversion-analytics.js"), "utf8");
  const calls = [];
  const window = Object.assign(eventTarget(), {
    plausible: (...args) => calls.push(JSON.parse(JSON.stringify(args))),
    setTimeout() { throw new Error("callback is available; no timer is expected"); },
    clearTimeout() { throw new Error("callback is available; no timer is expected"); }
  });
  vm.runInContext(helper, vm.createContext({ window }));
  const api = window.SiteConversionAnalytics;

  api.resumeAction("view");
  assert.deepEqual(calls, [
    ["resume_action", { props: { action: "view", format: "pdf", page_group: "resume" } }]
  ]);
  api.resumeAction("download");
  assert.deepEqual(calls[1], [
    "resume_action", { props: { action: "download", format: "pdf", page_group: "resume" } }
  ]);

  const countBeforeInvalid = calls.length;
  api.resumeAction("other");
  api.resumeAction("view", "extra");
  api.contactAction("email_open", "extra");
  api.contactAction("copy_email", "unknown");
  api.contactAction("copy_email", "success", "extra");
  assert.equal(calls.length, countBeforeInvalid);
});

test("resume page wiring forwards view and download through the actual helper without preventing defaults", async () => {
  const html = await readFile(join(repo, "resume/index.html"), "utf8");
  const helper = await readFile(join(repo, "assets/js/site-conversion-analytics.js"), "utf8");
  assert.match(html, /<script defer src="\/assets\/js\/site-conversion-analytics\.js"><\/script>/);
  assert.match(html, /href="Resume-MantoshKumar-MSc-CS\.pdf" target="_blank" rel="noreferrer">View résumé PDF/);
  assert.match(html, /href="Resume-MantoshKumar-MSc-CS\.pdf" download>/);
  const calls = [];
  const window = Object.assign(eventTarget(), {
    plausible: (...args) => calls.push(JSON.parse(JSON.stringify(args))),
    setTimeout() { throw new Error("callback is available; no timer is expected"); },
    clearTimeout() { throw new Error("callback is available; no timer is expected"); }
  });
  const links = [false, true].map(download => ({
    download,
    addEventListener(type, handler) { assert.equal(type, "click"); this.handler = handler; },
    hasAttribute(name) { return name === "download" && download; }
  }));
  const document = {
    querySelectorAll(selector) {
      assert.equal(selector, 'a[href="Resume-MantoshKumar-MSc-CS.pdf"]');
      return links;
    }
  };
  const context = vm.createContext({ window, document });
  vm.runInContext(helper, context);
  vm.runInContext(inlineScript(html, "SiteConversionAnalytics?.resumeAction"), context);

  let prevented = false;
  links[0].handler({ preventDefault() { prevented = true; } });
  links[1].handler({ preventDefault() { prevented = true; } });
  assert.deepEqual(calls, [
    ["resume_action", { props: { action: "view", format: "pdf", page_group: "resume" } }],
    ["resume_action", { props: { action: "download", format: "pdf", page_group: "resume" } }]
  ]);
  assert.equal(prevented, false);
});

test("a throwing analytics callback does not interfere with a résumé click", async () => {
  const html = await readFile(join(repo, "resume/index.html"), "utf8");
  const helper = await readFile(join(repo, "assets/js/site-conversion-analytics.js"), "utf8");
  const window = Object.assign(eventTarget(), {
    plausible() { throw new Error("synthetic callback failure"); },
    setTimeout() { throw new Error("callback exists"); },
    clearTimeout() { throw new Error("callback exists"); }
  });
  const link = {
    addEventListener(_type, handler) { this.handler = handler; },
    hasAttribute() { return false; }
  };
  const document = { querySelectorAll: () => [link] };
  const context = vm.createContext({ window, document });
  vm.runInContext(helper, context);
  vm.runInContext(inlineScript(html, "SiteConversionAnalytics?.resumeAction"), context);
  let prevented = false;
  assert.doesNotThrow(() => link.handler({ preventDefault() { prevented = true; } }));
  assert.equal(prevented, false);
});

test("contact wiring reports each settled clipboard result while only the latest attempt changes status", async () => {
  const html = await readFile(join(repo, "contact/index.html"), "utf8");
  assert.match(html, /<script defer src="\/assets\/js\/site-conversion-analytics\.js"><\/script>/);
  const telemetry = [];
  const pending = [];
  const listeners = eventTarget();
  const window = Object.assign(listeners, {
    SiteConversionAnalytics: { contactAction: (...args) => telemetry.push(args) },
    setTimeout() { return 1; },
    clearTimeout() {}
  });
  const emailLink = { addEventListener(type, handler) { assert.equal(type, "click"); this.handler = handler; } };
  const button = {
    textContent: "Copy email",
    addEventListener(type, handler) { assert.equal(type, "click"); this.handler = handler; }
  };
  const status = { textContent: "" };
  const document = {
    querySelector(selector) {
      if (selector === 'a[href^="mailto:"]') return emailLink;
      if (selector === "#copy-email") return button;
      if (selector === "#copy-email-status") return status;
      throw new Error("unexpected selector");
    }
  };
  const navigator = {
    clipboard: {
      writeText() {
        return new Promise((resolve, reject) => pending.push({ resolve, reject }));
      }
    }
  };
  vm.runInContext(inlineScript(html, 'contactAction("email_open")'), vm.createContext({ window, document, navigator }));

  emailLink.handler({ preventDefault() { throw new Error("default navigation was blocked"); } });
  const older = button.handler();
  const latest = button.handler();
  pending[1].reject(new Error("synthetic clipboard rejection"));
  await latest;
  pending[0].resolve();
  await older;
  assert.deepEqual(telemetry, [["email_open"], ["copy_email", "failed"], ["copy_email", "success"]]);
  assert.equal(button.textContent, "Copy email");
  assert.match(status.textContent, /^Could not copy\. Email /);

  const unavailableTelemetry = [];
  const unavailableButton = { textContent: "Copy email", addEventListener(_type, handler) { this.handler = handler; } };
  const unavailableStatus = { textContent: "" };
  const unavailableWindow = {
    SiteConversionAnalytics: { contactAction: (...args) => unavailableTelemetry.push(args) },
    setTimeout() { return 1; },
    clearTimeout() {}
  };
  const unavailableDocument = {
    querySelector(selector) {
      if (selector === 'a[href^="mailto:"]') return { addEventListener() {} };
      if (selector === "#copy-email") return unavailableButton;
      if (selector === "#copy-email-status") return unavailableStatus;
      throw new Error("unexpected selector");
    }
  };
  vm.runInContext(inlineScript(html, 'contactAction("email_open")'), vm.createContext({
    window: unavailableWindow,
    document: unavailableDocument,
    navigator: {}
  }));
  await unavailableButton.handler();
  assert.deepEqual(unavailableTelemetry, [["copy_email", "failed"]]);
  assert.match(unavailableStatus.textContent, /^Could not copy\. Email /);
});

test("generated pages retain conversion loader references and the real builder copies the helper bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "conversion-pages-"));
  try {
    const buildSource = await readFile(join(repo, "scripts/build-pages.mjs"), "utf8");
    const entriesMatch = buildSource.match(/const publicEntries = (\[[\s\S]*?\]);/);
    assert.ok(entriesMatch, "expected the actual builder publicEntries array");
    const publicEntries = JSON.parse(entriesMatch[1]);

    for (const entry of publicEntries) {
      await mkdir(dirname(join(root, entry)), { recursive: true });
      await cp(join(repo, entry), join(root, entry), { recursive: true });
    }
    await cp(join(repo, "seo.config.json"), join(root, "seo.config.json"));
    await mkdir(join(root, "scripts/verification"), { recursive: true });
    for (const path of ["scripts/build-pages.mjs", "scripts/generate-seo.mjs",
      "scripts/verification/google10e2869e3c05c107.html.txt"]) {
      await cp(join(repo, path), join(root, path));
    }

    const helperBytes = await readFile(join(repo, "assets/js/site-conversion-analytics.js"));
    const result = spawnSync(process.execPath, ["scripts/build-pages.mjs"], {
      cwd: root, encoding: "utf8"
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(result.error, undefined);
    assert.deepEqual(
      await readFile(join(root, "dist/assets/js/site-conversion-analytics.js")),
      helperBytes
    );
    for (const path of ["resume/index.html", "contact/index.html"]) {
      const html = await readFile(join(root, "dist", path), "utf8");
      assert.equal(
        (html.match(/src="\/assets\/js\/site-conversion-analytics\.js"/g) || []).length,
        1
      );
    }
    assert.deepEqual(
      await readFile(join(root, "dist/google10e2869e3c05c107.html")),
      await readFile(join(repo, "scripts/verification/google10e2869e3c05c107.html.txt"))
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
