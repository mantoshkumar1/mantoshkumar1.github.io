import { test } from "@playwright/test";
import "../tests/browser/cross-browser-critical.spec.mjs";

const FRAME_SAMPLE_CAP = 1200;
const nodeWindows = new Map();

// The complete critical spec above remains the source of all assertions and network restrictions.
// These hooks only observe its test windows; they never alter clicks, timing, routes, or page state.
test.beforeEach(async ({ page }, testInfo) => {
  nodeWindows.set(testInfo.testId, {
    startedAt: new Date().toISOString(),
    startedEpochMs: Date.now(),
    startedMonotonicMs: performance.now()
  });

  await page.addInitScript(({ frameSampleCap }) => {
    const state = {
      startedAt: performance.now(),
      frameCount: 0,
      omittedFrameCount: 0,
      sampleCap: frameSampleCap,
      frames: [],
      actionEvents: [],
      visibilityEvents: [{ at: performance.now(), state: document.visibilityState }],
      mainScriptResources: [],
      stopped: false,
      observer: null
    };

    function targetRect(element) {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        tag: element.tagName,
        id: element.id || null,
        className: typeof element.className === "string" ? element.className.slice(0, 120) : null,
        ariaLabel: (element.getAttribute("aria-label") || "").slice(0, 120),
        text: (element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120),
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
        transform: style.transform,
        animationName: style.animationName,
        animationDuration: style.animationDuration,
        animationPlayState: style.animationPlayState,
        transitionProperty: style.transitionProperty,
        transitionDuration: style.transitionDuration
      };
    }

    function experienceLink() {
      const links = [...document.querySelectorAll("a")];
      return links.find((element) => /view\s+experience/i.test(element.textContent || "")) || null;
    }

    function recordResource(entry) {
      let pathname;
      try {
        pathname = new URL(entry.name, location.href).pathname;
      } catch {
        return;
      }
      if (!pathname.endsWith("/assets/js/main.js") || state.mainScriptResources.length >= 16) return;
      state.mainScriptResources.push({
        name: entry.name,
        startTime: entry.startTime,
        fetchStart: entry.fetchStart,
        requestStart: entry.requestStart,
        responseStart: entry.responseStart,
        responseEnd: entry.responseEnd,
        duration: entry.duration,
        transferSize: entry.transferSize,
        encodedBodySize: entry.encodedBodySize,
        decodedBodySize: entry.decodedBodySize
      });
    }

    try {
      state.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) recordResource(entry);
      });
      state.observer.observe({ type: "resource", buffered: true });
    } catch (error) {
      state.resourceObserverError = String(error).slice(0, 240);
    }

    document.addEventListener("visibilitychange", () => {
      if (state.visibilityEvents.length < 32) {
        state.visibilityEvents.push({ at: performance.now(), state: document.visibilityState });
      }
    });

    for (const type of ["pointerdown", "pointerup", "click", "focusin"]) {
      document.addEventListener(type, (event) => {
        if (state.actionEvents.length >= 64 || !(event.target instanceof Element)) return;
        const target = event.target.closest("a, button");
        if (!target) return;
        const text = (target.textContent || "").trim().replace(/\s+/g, " ");
        const label = target.getAttribute("aria-label") || text;
        if (target.id !== "ask-mantosh-send" && !/view\s+experience/i.test(label)) return;
        state.actionEvents.push({
          type,
          at: performance.now(),
          trusted: event.isTrusted,
          id: target.id || null,
          label: label.slice(0, 120),
          href: target.getAttribute("href"),
          pointerType: event.pointerType || null
        });
      }, { capture: true, passive: true });
    }

    function sampleFrame(timestamp) {
      if (state.stopped) return;
      state.frameCount += 1;
      if (state.frames.length < frameSampleCap) {
        state.frames.push({
          at: timestamp,
          visibility: document.visibilityState,
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          experience: targetRect(experienceLink()),
          sendButton: targetRect(document.getElementById("ask-mantosh-send")),
          panel: targetRect(document.getElementById("ask-mantosh-panel"))
        });
      } else {
        state.omittedFrameCount += 1;
      }
      requestAnimationFrame(sampleFrame);
    }

    window.__webkitActionabilityObservationR929 = state;
    requestAnimationFrame(sampleFrame);
  }, { frameSampleCap: FRAME_SAMPLE_CAP });
});

test.afterEach(async ({ page }, testInfo) => {
  const nodeStart = nodeWindows.get(testInfo.testId) || null;
  nodeWindows.delete(testInfo.testId);
  const endedEpochMs = Date.now();
  const endedAt = new Date(endedEpochMs).toISOString();
  const endedMonotonicMs = performance.now();
  let browserObservation = null;
  let observationError = null;

  try {
    browserObservation = await page.evaluate(() => {
      const state = window.__webkitActionabilityObservationR929;
      if (!state) return { unavailable: "init script did not run" };
      if (state.observer) {
        for (const entry of state.observer.takeRecords()) {
          let pathname;
          try { pathname = new URL(entry.name, location.href).pathname; } catch { continue; }
          if (!pathname.endsWith("/assets/js/main.js") || state.mainScriptResources.length >= 16) continue;
          state.mainScriptResources.push({
            name: entry.name,
            startTime: entry.startTime,
            fetchStart: entry.fetchStart,
            requestStart: entry.requestStart,
            responseStart: entry.responseStart,
            responseEnd: entry.responseEnd,
            duration: entry.duration,
            transferSize: entry.transferSize,
            encodedBodySize: entry.encodedBodySize,
            decodedBodySize: entry.decodedBodySize
          });
        }
        state.observer.disconnect();
      }
      state.stopped = true;
      return {
        timeOrigin: performance.timeOrigin,
        startedAt: state.startedAt,
        endedAt: performance.now(),
        frameCount: state.frameCount,
        storedFrameCount: state.frames.length,
        omittedFrameCount: state.omittedFrameCount,
        frames: state.frames,
        actionEvents: state.actionEvents,
        visibilityEvents: state.visibilityEvents,
        mainScriptResources: state.mainScriptResources,
        resourceObserverError: state.resourceObserverError || null
      };
    });
  } catch (error) {
    observationError = String(error).slice(0, 500);
  }

  const record = {
    schema: "webkit-actionability-observation-r929-v1",
    runId: process.env.GITHUB_RUN_ID || null,
    runAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
    mode: process.env.WEBKIT_DIAGNOSTIC_MODE || "unspecified",
    project: testInfo.project.name,
    workerIndex: testInfo.workerIndex,
    parallelIndex: testInfo.parallelIndex,
    testId: testInfo.testId,
    title: testInfo.title,
    retry: testInfo.retry,
    status: testInfo.status,
    nodeWindow: nodeStart ? {
      startedAt: nodeStart.startedAt,
      startedEpochMs: nodeStart.startedEpochMs,
      startedMonotonicMs: nodeStart.startedMonotonicMs,
      endedAt,
      endedEpochMs,
      endedMonotonicMs,
      durationMs: endedMonotonicMs - nodeStart.startedMonotonicMs
    } : null,
    browserObservation,
    observationError
  };
  const text = JSON.stringify(record);
  const safeTitle = testInfo.title.replace(/[^a-z0-9-]+/gi, "-").slice(0, 60);
  try {
    await testInfo.attach("webkit-observation-" + safeTitle, {
      body: Buffer.from(text),
      contentType: "application/json"
    });
  } catch (error) {
    console.warn("R929 observation attachment unavailable:", String(error).slice(0, 500));
  }
});
