import { test, expect } from "@playwright/test";

const OBSERVER_LIFETIME_MS = 6500;
const ARM_CALLER_BUDGET_MS = 100;
const ATTACHMENT_CAP_BYTES = 16 * 1024;
let observerSerial = 0;

function nodeClockBracket() {
  return { wallMs: Date.now(), monotonicMs: performance.now() };
}

function settleWithin(promise, budgetMs) {
  let timer;
  const result = Promise.race([
    Promise.resolve(promise).then(
      (value) => ({ kind: "resolved", value }),
      () => ({ kind: "rejected" })
    ),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve({ kind: "deadline" }), budgetMs);
    })
  ]);
  return result.finally(() => clearTimeout(timer));
}

// This function is serialized by Playwright into the page. Keep it closure-free.
function installRafObserverInPage(target, { id, lifetimeMs }) {
  const doc = target && target.ownerDocument;
  const win = doc && doc.defaultView;
  if (!doc || !win || !win.performance || !win.requestAnimationFrame) {
    return { status: "unavailable", code: "page-primitives-missing" };
  }

  win.__webkitRafObservationStates ??= new Map();
  const firstCap = 150;
  const tailCap = 150;
  const startedAt = win.performance.now();
  const state = {
    id, active: true, stopReason: "active",
    timeOrigin: win.performance.timeOrigin, armNow: startedAt,
    callbackCount: 0, readAttemptCount: 0, readSuccessCount: 0, readFailureCount: 0,
    equalReadPairs: 0, changedReadPairs: 0,
    maxDeltaPx: 0, maxCallbackGapMs: 0, maxSuccessfulReadGapMs: 0,
    callbackCostTotalMs: 0, callbackCostMaxMs: 0,
    firstRecords: [], tailRecords: [], previousRect: null,
    previousCallbackRafTime: null, previousSuccessfulReadRafTime: null,
    invalidCallbackTimestampCount: 0,
    rafId: null, watchdogId: null, stoppedAt: null
  };

  const stop = (reason) => {
    if (!state.active) return;
    state.active = false;
    state.stopReason = reason;
    state.stoppedAt = win.performance.now();
    if (state.rafId !== null) {
      try { win.cancelAnimationFrame(state.rafId); } catch {}
      state.rafId = null;
    }
    if (state.watchdogId !== null) {
      try { win.clearTimeout(state.watchdogId); } catch {}
      state.watchdogId = null;
    }
    try { win.removeEventListener("pagehide", onPageHide); } catch {}
  };
  const onPageHide = () => stop("pagehide");
  state.stop = stop;

  const schedule = () => {
    if (!state.active) return;
    try {
      state.rafId = win.requestAnimationFrame(onFrame);
    } catch {
      stop("raf-schedule-failed");
    }
  };
  const onFrame = (rafTime) => {
    state.rafId = null;
    if (!state.active) return;
    state.callbackCount += 1;
    const finiteRafTime = Number.isFinite(rafTime) ? rafTime : null;
    if (finiteRafTime !== null) {
      if (state.previousCallbackRafTime !== null) {
        state.maxCallbackGapMs = Math.max(
          state.maxCallbackGapMs, finiteRafTime - state.previousCallbackRafTime
        );
      }
      state.previousCallbackRafTime = finiteRafTime;
    } else {
      state.invalidCallbackTimestampCount += 1;
      state.previousCallbackRafTime = null;
    }
    const callbackStart = win.performance.now();
    try {
      if (callbackStart - startedAt >= lifetimeMs) {
        stop("watchdog-frame");
        return;
      }
      if (!target.isConnected) {
        stop("target-detached");
        return;
      }

      state.readAttemptCount += 1;
      try {
        const r = target.getBoundingClientRect();
        const rect = [r.x, r.y, r.width, r.height];
        if (!rect.every(Number.isFinite)) throw new TypeError("non-finite-rect");
        state.readSuccessCount += 1;
        if (finiteRafTime !== null) {
          if (state.previousSuccessfulReadRafTime !== null) {
            state.maxSuccessfulReadGapMs = Math.max(
              state.maxSuccessfulReadGapMs, finiteRafTime - state.previousSuccessfulReadRafTime
            );
          }
          state.previousSuccessfulReadRafTime = finiteRafTime;
        } else {
          state.previousSuccessfulReadRafTime = null;
        }
        if (state.previousRect !== null) {
          const delta = Math.max(
            Math.abs(rect[0] - state.previousRect[0]),
            Math.abs(rect[1] - state.previousRect[1]),
            Math.abs(rect[2] - state.previousRect[2]),
            Math.abs(rect[3] - state.previousRect[3])
          );
          if (delta === 0) state.equalReadPairs += 1;
          else state.changedReadPairs += 1;
          state.maxDeltaPx = Math.max(state.maxDeltaPx, delta);
        }
        state.previousRect = rect;
        const visibility = doc.visibilityState === "visible" ? 1
          : doc.visibilityState === "hidden" ? 0 : -1;
        const record = [state.readSuccessCount, finiteRafTime, ...rect, target.isConnected ? 1 : 0, visibility];
        if (state.firstRecords.length < firstCap) {
          state.firstRecords.push(record);
        } else {
          state.tailRecords.push(record);
          if (state.tailRecords.length > tailCap) state.tailRecords.shift();
        }
      } catch {
        state.readFailureCount += 1;
      }
    } finally {
      const elapsed = win.performance.now() - callbackStart;
      const cost = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
      state.callbackCostTotalMs += cost;
      state.callbackCostMaxMs = Math.max(state.callbackCostMaxMs, cost);
    }
    schedule();
  };

  win.__webkitRafObservationStates.set(id, state);
  try {
    win.addEventListener("pagehide", onPageHide, { once: true });
    state.watchdogId = win.setTimeout(() => stop("watchdog-timer"), lifetimeMs);
    schedule();
  } catch {
    stop("arm-initialization-failed");
  }
  return {
    status: state.active ? "armed" : "unavailable",
    code: state.active ? "armed" : state.stopReason,
    pageTimeOrigin: state.timeOrigin, pageArmNow: state.armNow, lifetimeMs
  };
}

// This is also serialized into the current page, never resolved through the target locator.
function stopRafObserverInPage(id) {
  const states = window.__webkitRafObservationStates;
  const state = states && states.get(id);
  if (!state) return { status: "unavailable", code: "document-state-not-found" };
  state.stop("node-stop");
  const records = state.firstRecords.concat(state.tailRecords);
  const result = {
    status: "stopped", code: state.stopReason, timeOrigin: state.timeOrigin,
    armNow: state.armNow, stopNow: state.stoppedAt,
    callbackCount: state.callbackCount,
    readAttemptCount: state.readAttemptCount,
    readSuccessCount: state.readSuccessCount,
    readFailureCount: state.readFailureCount,
    storedRecordCount: records.length,
    omittedRecordCount: state.readSuccessCount - records.length,
    successfulReadPairSemantics: "adjacent successful geometry reads; may span failed callbacks",
    equalReadPairs: state.equalReadPairs, changedReadPairs: state.changedReadPairs,
    maxDeltaPx: state.maxDeltaPx,
    maxCallbackGapMs: state.maxCallbackGapMs,
    maxSuccessfulReadGapMs: state.maxSuccessfulReadGapMs,
    invalidCallbackTimestampCount: state.invalidCallbackTimestampCount,
    callbackCostTotalMs: state.callbackCostTotalMs,
    callbackCostMaxMs: state.callbackCostMaxMs, records
  };
  states.delete(id);
  return result;
}

function startRafObserver(locator, id) {
  return locator.evaluate(installRafObserverInPage,
    { id, lifetimeMs: OBSERVER_LIFETIME_MS }, { timeout: 250 });
}

function stopRafObserver(page, id) {
  return page.evaluate(stopRafObserverInPage, id);
}

function captureFailureSample(locator) {
  return locator.evaluate((target) => {
    const clip = (value) => String(value ?? "").slice(0, 160);
    const describe = (el) => el ? {
      tag: clip(el.tagName), id: clip(el.id), class: clip(el.getAttribute("class"))
    } : null;
    const style = (el) => {
      const s = getComputedStyle(el);
      return Object.fromEntries([
        "display", "visibility", "opacity", "pointerEvents", "transform",
        "animationName", "animationDuration", "animationPlayState",
        "transitionProperty", "transitionDuration"
      ].map((key) => [key, clip(s[key])]));
    };
    const rect = target.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const inViewport = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
    const hit = inViewport && typeof document.elementFromPoint === "function"
      ? document.elementFromPoint(x, y) : null;
    const ancestors = [];
    let el = target.parentElement;
    for (let i = 0; el && i < 6; i++, el = el.parentElement) {
      ancestors.push({ element: describe(el), style: style(el) });
    }
    const animations = typeof target.getAnimations === "function"
      ? target.getAnimations().slice(0, 8).map((a) => ({
        playState: clip(a.playState), currentTime: clip(a.currentTime)
      })) : null;
    return {
      name: "recruiter-first-click-post-failure",
      url: clip(location.href), readyState: document.readyState,
      visibilityState: document.visibilityState,
      timestamp: new Date().toISOString(), timeOrigin: performance.timeOrigin,
      elapsed: performance.now(),
      reducedMotion: typeof matchMedia === "function"
        ? matchMedia("(prefers-reduced-motion: reduce)").matches : null,
      viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY },
      target: { ...describe(target), href: clip(target.getAttribute("href")),
        text: clip(target.textContent), style: style(target) },
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      hitTest: { x, y, inViewport, element: describe(hit),
        targetContainsHit: hit ? target.contains(hit) : null },
      ancestors, animations
    };
  }, undefined, { timeout: 250 });
}

function makeFailureAttachment(sample, observation, clock, status) {
  if (!sample || typeof sample !== "object" || Array.isArray(sample)) {
    return { status: "sample-unavailable" };
  }
  if (Object.prototype.hasOwnProperty.call(sample, "webkitObservationV1")) {
    return { status: "sample-namespace-conflict" };
  }
  const records = Array.isArray(observation?.records) ? observation.records.slice() : [];
  let serializationOmittedCount = 0;
  const render = () => JSON.stringify({
    ...sample,
    webkitObservationV1: {
      schemaVersion: 1, identity: "recruiter-first-click",
      clock: { basis: "Node wall/monotonic brackets; page clock is separate", ...clock }, status,
      observation: observation ? {
        ...observation, records,
        serializedStoredRecordCount: records.length,
        serializationOmittedCount,
        totalOmittedRecordCount: (observation.omittedRecordCount || 0) + serializationOmittedCount
      } : { status: "unavailable", records: [], serializationOmittedCount: 0 }
    }
  });
  let json = render();
  while (Buffer.byteLength(json, "utf8") > ATTACHMENT_CAP_BYTES && records.length > 2) {
    records.splice(Math.floor(records.length / 2), 1);
    serializationOmittedCount += 1;
    json = render();
  }
  if (Buffer.byteLength(json, "utf8") > ATTACHMENT_CAP_BYTES) {
    return { status: "over-budget", byteLength: Buffer.byteLength(json, "utf8") };
  }
  return {
    status: serializationOmittedCount ? "attached-with-detail-truncation" : "attached",
    byteLength: Buffer.byteLength(json, "utf8"), body: Buffer.from(json)
  };
}

function emitFailureSummary(summary) {
  const finite = (value) => Number.isFinite(value) ? value : null;
  try {
    console.log("[webkit-raf-observation]", JSON.stringify({
      identity: "recruiter-first-click",
      armCode: summary.armCode,
      stopCode: summary.stopCode,
      sampleCode: summary.sampleCode,
      attachmentCode: summary.attachmentCode,
      callbackCount: finite(summary.callbackCount),
      readAttemptCount: finite(summary.readAttemptCount),
      readSuccessCount: finite(summary.readSuccessCount),
      readFailureCount: finite(summary.readFailureCount),
      omittedRecordCount: finite(summary.omittedRecordCount),
      maxCallbackGapMs: finite(summary.maxCallbackGapMs),
      maxSuccessfulReadGapMs: finite(summary.maxSuccessfulReadGapMs),
      invalidCallbackTimestampCount: finite(summary.invalidCallbackTimestampCount),
      maxDeltaPx: finite(summary.maxDeltaPx),
      callbackCostTotalMs: finite(summary.callbackCostTotalMs),
      callbackCostMaxMs: finite(summary.callbackCostMaxMs)
    }));
  } catch {}
}

async function clickWithFailureSample(locator, testInfo) {
  const page = locator.page();
  const id = "webkit-observation-" + Date.now() + "-" + (++observerSerial);
  const clock = {};
  let armCode = "not-started";
  let armPromise = null;
  const armStart = nodeClockBracket();
  try {
    armPromise = startRafObserver(locator, id);
    const armed = await settleWithin(armPromise, ARM_CALLER_BUDGET_MS);
    clock.armStart = armStart;
    clock.armSettled = nodeClockBracket();
    armCode = armed.kind === "resolved" && armed.value?.status === "armed" ? "armed"
      : armed.kind === "deadline" ? "caller-deadline" : "arm-unavailable";
    if (armed.kind === "deadline") {
      // A caller deadline does not cancel page work. Clean up if it resolves late;
      // the page watchdog/pagehide remains the independent fallback.
      armPromise.then(() => Promise.resolve().then(() => stopRafObserver(page, id))
        .catch(() => undefined), () => undefined).catch(() => undefined);
    }
  } catch {
    clock.armStart = armStart;
    clock.armSettled = nodeClockBracket();
    armCode = "arm-unavailable";
  }

  const clickInvoke = nodeClockBracket();
  clock.clickInvoke = clickInvoke;
  try {
    await locator.click();
    clock.clickSettled = nodeClockBracket();
    if (armCode === "armed") {
      Promise.resolve().then(() => stopRafObserver(page, id)).catch(() => undefined);
    }
    return;
  } catch (originalError) {
    clock.clickSettled = nodeClockBracket();
    let sample = null;
    let sampleCode = "unavailable";
    clock.sampleInvoke = nodeClockBracket();
    try {
      const sampled = await settleWithin(captureFailureSample(locator), 300);
      if (sampled.kind === "resolved") {
        sample = sampled.value;
        sampleCode = "captured";
      } else {
        sampleCode = sampled.kind === "deadline" ? "caller-deadline" : "unavailable";
      }
    } catch {
      sampleCode = "unavailable";
    }
    clock.sampleSettled = nodeClockBracket();

    let observation = null;
    let stopCode = "not-attempted";
    if (armCode === "armed") {
      clock.stopInvoke = nodeClockBracket();
      try {
        const stopped = await settleWithin(stopRafObserver(page, id), 300);
        clock.stopSettled = nodeClockBracket();
        if (stopped.kind === "resolved" && stopped.value?.status === "stopped") {
          observation = stopped.value;
          stopCode = stopped.value.code;
        } else {
          stopCode = stopped.kind === "deadline" ? "caller-deadline" : "unavailable";
        }
      } catch {
        clock.stopSettled = nodeClockBracket();
        stopCode = "unavailable";
      }
    } else {
      stopCode = "arm-unavailable";
    }

    let attachmentCode = "unavailable";
    let attachmentBytes = null;
    try {
      const attachment = makeFailureAttachment(sample, observation, clock, {
        armCode, stopCode, sampleCode
      });
      attachmentCode = attachment.status;
      attachmentBytes = attachment.byteLength ?? null;
      if (attachment.body) {
        const attached = await settleWithin(testInfo.attach(
          "recruiter-first-click-post-failure",
          { body: attachment.body, contentType: "application/json" }
        ), 500);
        if (attached.kind !== "resolved") attachmentCode = "attach-unavailable";
      }
    } catch {
      attachmentCode = "attach-unavailable";
    }

    emitFailureSummary({
      armCode, stopCode, sampleCode, attachmentCode,
      callbackCount: observation?.callbackCount,
      readAttemptCount: observation?.readAttemptCount,
      readSuccessCount: observation?.readSuccessCount,
      readFailureCount: observation?.readFailureCount,
      omittedRecordCount: observation?.omittedRecordCount,
      maxCallbackGapMs: observation?.maxCallbackGapMs,
      maxSuccessfulReadGapMs: observation?.maxSuccessfulReadGapMs,
      invalidCallbackTimestampCount: observation?.invalidCallbackTimestampCount,
      maxDeltaPx: observation?.maxDeltaPx,
      callbackCostTotalMs: observation?.callbackCostTotalMs,
      callbackCostMaxMs: observation?.callbackCostMaxMs,
      attachmentBytes
    });
    throw originalError;
  }
}

// Only the local build and the controlled Ask response may be reached.
test.beforeEach(async ({ context, baseURL }) => {
  const localOrigin = new URL(baseURL).origin;
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin === localOrigin) return route.continue();
    return route.abort();
  });
});

test("recruiter path exposes résumé resources", async ({ page }, testInfo) => {
  await page.goto("/");
  await clickWithFailureSample(page.getByRole("link", { name: /View experience/ }).first(), testInfo);
  await expect(page).toHaveURL(/\/experience\/$/);
  await page.getByRole("link", { name: /See projects/ }).last().click();
  await expect(page).toHaveURL(/\/projects\/$/);
  await page.getByRole("link", { name: /View experience/ }).last().click();
  await expect(page).toHaveURL(/\/experience\/$/);
  await page.getByRole("link", { name: /View résumé/ }).last().click();
  await expect(page).toHaveURL(/\/resume\/$/);
  await expect(page.getByRole("link", { name: /View résumé PDF/ })).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: /Download résumé/ })).toHaveAttribute("download", "");
  await page.getByRole("link", { name: /Discuss a role/ }).first().click();
  await expect(page).toHaveURL(/\/contact\/$/);
});

test("responsive navigation and appearance persist", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const toggle = page.locator("#mobile-nav-toggle");
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#primary-navigation").getByRole("link").first()).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  for (const theme of ["auto", "light", "dark", "soft", "contrast"]) {
    await toggle.click();
    await page.getByLabel("Appearance").selectOption(theme);
    const checkTheme = async () => {
      await expect(page.locator("#appearance-select")).toHaveValue(theme);
      if (theme === "auto") await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
      else await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    };
    await checkTheme();
    await page.reload();
    await checkTheme();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  }
});

test("Ask Mantosh uses a controlled response and clears the conversation", async ({ page, context }) => {
  let requests = 0;
  await context.route("https://ask-mantosh.mantoshk234.workers.dev/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type, accept"
      } });
    }
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON().question).toBe("How does the validation platform work?");
    requests += 1;
    await route.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        answer: "The validation platform centralizes release evidence.",
        sources: [], recommendations: [], followUpQuestions: [], confidence: "high", success: true
      })
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  await page.locator("#ask-mantosh-input").fill("How does the validation platform work?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator(".ask-mantosh-message.assistant")).toContainText("centralizes release evidence");
  expect(requests).toBe(1);
  await page.locator("#ask-mantosh-minimize").click();
  await expect(page.locator("#ask-mantosh-panel")).toBeHidden();
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  await expect(page.locator(".ask-mantosh-message.user")).toContainText("How does the validation platform work?");
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#ask-mantosh-clear").click();
  await expect(page.locator("#ask-mantosh-panel")).toBeHidden();
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  await expect(page.locator(".ask-mantosh-message.user")).toHaveCount(0);
  expect(requests).toBe(1);
});
