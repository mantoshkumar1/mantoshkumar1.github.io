import { test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

const FRAME_SAMPLE_CAP = 300;
const DOCUMENT_SAMPLE_CAP = 8;
const PERSISTED_CHARACTER_CAP = 1_500_000;
const STORAGE_KEY = "__webkitActionabilityObservationR942";
const nodeWindows = new Map();

// The complete critical spec above remains the source of all assertions and network restrictions.
// These hooks only observe its test windows; they never alter clicks, timing, routes, or page state.
const fullMatrixMode = process.env.WEBKIT_DIAGNOSTIC_MODE === "full-matrix";
const targetRecruiterSource = "tests/browser/cross-browser-critical.spec.mjs";
const targetRecruiterTitle = "recruiter path exposes résumé resources";
const repoRoot = fileURLToPath(new URL("../", import.meta.url));

function relativeSource(testInfo) {
  return relative(repoRoot, testInfo.file).replaceAll("\\", "/");
}

function shouldCaptureBrowser(testInfo) {
  return !fullMatrixMode ||
    (relativeSource(testInfo) === targetRecruiterSource && testInfo.title === targetRecruiterTitle);
}

test.beforeEach(async ({ page }, testInfo) => {
  const captureBrowser = shouldCaptureBrowser(testInfo);
  nodeWindows.set(testInfo.testId, {
    startedAt: new Date().toISOString(),
    startedEpochMs: Date.now(),
    startedMonotonicMs: performance.now(),
    captureBrowser
  });
  if (!captureBrowser) return;

  await page.addInitScript(({ frameSampleCap, documentSampleCap, persistedCharacterCap, storageKey }) => {
    function readStoredDocuments() {
      try {
        const parsed = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
        return {
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          omittedDocumentCount: Number.isInteger(parsed.omittedDocumentCount) ? parsed.omittedDocumentCount : 0,
          storageError: parsed.storageError || null
        };
      } catch (error) {
        return { documents: [], omittedDocumentCount: 0, storageError: String(error).slice(0, 240) };
      }
    }

    const state = {
      startedAt: performance.now(),
      startedUrl: location.href,
      frameCount: 0,
      omittedFrameCount: 0,
      samplingCostTotalMs: 0,
      samplingCostMaxMs: 0,
      navigationPersistenceDurationMs: 0,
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
        name: entry.name.slice(0, 500),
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
          href: (target.getAttribute("href") || "").slice(0, 256),
          pointerType: event.pointerType || null
        });
      }, { capture: true, passive: true });
    }

    function snapshotDocument() {
      if (state.observer) {
        for (const entry of state.observer.takeRecords()) recordResource(entry);
        state.observer.disconnect();
        state.observer = null;
      }
      state.stopped = true;
      return {
        url: location.href.slice(0, 1000),
        timeOrigin: performance.timeOrigin,
        startedAt: state.startedAt,
        endedAt: performance.now(),
        frameCount: state.frameCount,
        storedFrameCount: state.frames.length,
        omittedFrameCount: state.omittedFrameCount,
        samplingCostTotalMs: state.samplingCostTotalMs,
        samplingCostMaxMs: state.samplingCostMaxMs,
        navigationPersistenceDurationMs: state.navigationPersistenceDurationMs,
        frames: state.frames,
        actionEvents: state.actionEvents,
        visibilityEvents: state.visibilityEvents,
        mainScriptResources: state.mainScriptResources,
        resourceObserverError: state.resourceObserverError || null
      };
    }

    function appendBounded(store, documentSnapshot) {
      store.documents.push(documentSnapshot);
      while (store.documents.length > documentSampleCap) {
        // Preserve the first document (homepage) and the most recent navigation windows.
        store.documents.splice(1, 1);
        store.omittedDocumentCount += 1;
      }

      let serialized = JSON.stringify(store);
      while (serialized.length > persistedCharacterCap) {
        const target = store.documents.find((document) => document.frames.length > 1);
        if (!target) break;
        const before = target.frames.length;
        target.frames = target.frames.filter((_, index) => index % 2 === 0);
        target.omittedFrameCount += before - target.frames.length;
        serialized = JSON.stringify(store);
      }

      while (serialized.length > persistedCharacterCap && store.documents.length > 1) {
        store.documents.splice(1, 1);
        store.omittedDocumentCount += 1;
        serialized = JSON.stringify(store);
      }
      return serialized;
    }

    function persistCurrentDocument() {
      const persistenceStartedAt = performance.now();
      const store = readStoredDocuments();
      try {
        const documentSnapshot = snapshotDocument();
        documentSnapshot.navigationPersistenceDurationMs = performance.now() - persistenceStartedAt;
        sessionStorage.setItem(storageKey, appendBounded(store, documentSnapshot));
        state.navigationPersistenceDurationMs = documentSnapshot.navigationPersistenceDurationMs;
      } catch (error) {
        state.persistenceError = String(error).slice(0, 240);
      }
    }

    window.addEventListener("pagehide", persistCurrentDocument, { once: true });

    function sampleFrame(timestamp) {
      if (state.stopped) return;
      const sampleStartedAt = performance.now();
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
      const sampleCostMs = performance.now() - sampleStartedAt;
      state.samplingCostTotalMs += sampleCostMs;
      state.samplingCostMaxMs = Math.max(state.samplingCostMaxMs, sampleCostMs);
      requestAnimationFrame(sampleFrame);
    }

    window.__webkitActionabilityObservationR942 = {
      state,
      snapshotDocument,
      readStoredDocuments,
      appendBounded
    };
    requestAnimationFrame(sampleFrame);
  }, {
    frameSampleCap: FRAME_SAMPLE_CAP,
    documentSampleCap: DOCUMENT_SAMPLE_CAP,
    persistedCharacterCap: PERSISTED_CHARACTER_CAP,
    storageKey: STORAGE_KEY
  });
});

test.afterEach(async ({ page }, testInfo) => {
  const nodeStart = nodeWindows.get(testInfo.testId) || null;
  nodeWindows.delete(testInfo.testId);
  const endedEpochMs = Date.now();
  const endedAt = new Date(endedEpochMs).toISOString();
  const endedMonotonicMs = performance.now();
  let browserObservation = null;
  let observationError = null;

  if (nodeStart?.captureBrowser) {
    try {
      browserObservation = await page.evaluate(({ storageKey, documentSampleCap, persistedCharacterCap }) => {
      const hook = window.__webkitActionabilityObservationR942;
      if (!hook) {
        return {
          documents: [],
          omittedDocumentCount: 0,
          hookError: "R942 init hook did not run on the final document"
        };
      }

      const store = hook.readStoredDocuments();
      try {
        const serialized = hook.appendBounded(store, hook.snapshotDocument());
        sessionStorage.removeItem(storageKey);
        if (serialized.length > persistedCharacterCap) {
          return {
            documents: store.documents,
            omittedDocumentCount: store.omittedDocumentCount,
            hookError: "bounded observation exceeded its storage character cap"
          };
        }
      } catch (error) {
        store.storageError = String(error).slice(0, 240);
      }

      if (store.documents.length > documentSampleCap) {
        store.documents.splice(1, store.documents.length - documentSampleCap);
      }
      return {
        documents: store.documents,
        omittedDocumentCount: store.omittedDocumentCount,
        storageError: store.storageError || hook.state.persistenceError || null,
        currentDocumentCaptured: true
      };
    }, {
      storageKey: STORAGE_KEY,
      documentSampleCap: DOCUMENT_SAMPLE_CAP,
      persistedCharacterCap: PERSISTED_CHARACTER_CAP
    });
    } catch (error) {
      observationError = String(error).slice(0, 500);
    }
  }

  const sourceFile = relativeSource(testInfo);
  const record = {
    schema: "webkit-actionability-observation-r942-v3",
    runId: process.env.GITHUB_RUN_ID || null,
    runAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
    mode: process.env.WEBKIT_DIAGNOSTIC_MODE || "unspecified",
    project: testInfo.project.name,
    sourceFile,
    line: testInfo.line,
    column: testInfo.column,
    identityTitle: Array.isArray(testInfo.titlePath)
      ? testInfo.titlePath.slice(1).join(" › ") : testInfo.title,
    sampled: Boolean(nodeStart?.captureBrowser),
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
    observationError,
    persistenceError: false
  };
  const safeTitle = testInfo.title.replace(/[^a-z0-9-]+/gi, "-").slice(0, 60);
  const safeProject = testInfo.project.name.replace(/[^a-z0-9-]+/gi, "-");
  const safeTestId = testInfo.testId.replace(/[^a-z0-9-]+/gi, "-").slice(0, 40);
  try {
    const outputPath = testInfo.outputPath(
      "webkit-observation-" + safeProject + "-" + safeTitle +
      "-retry-" + testInfo.retry + "-" + safeTestId + ".json"
    );
    await writeFile(outputPath, JSON.stringify(record), { encoding: "utf8", flag: "wx" });
  } catch {
    record.persistenceError = true;
    process.stderr.write("WEBKIT_OBSERVATION_PERSISTENCE_ERROR\n");
  }
  process.stdout.write("WEBKIT_OBSERVATION " + JSON.stringify(safeSummary(record)) + "\n");
});

function safePageKind(url) {
  try {
    const path = new URL(url).pathname;
    return ["/", "/experience/", "/projects/", "/resume/", "/contact/"].includes(path)
      ? path : "other";
  } catch {
    return "invalid";
  }
}

function safeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function safeSummaryDocument(document) {
  const frames = Array.isArray(document.frames) ? document.frames : [];
  const times = frames.map((frame) => frame.at).filter(Number.isFinite);
  const gaps = times.slice(1).map((time, index) => time - times[index]);
  const geometry = frames.map((frame) => frame.experience).filter(Boolean);
  const bounds = (key) => {
    const values = geometry.map((sample) => sample[key]).filter(Number.isFinite);
    return values.length ? { min: Math.min(...values), max: Math.max(...values) } : null;
  };
  const actionTypes = ["pointerdown", "pointerup", "click", "focusin"];
  const events = Array.isArray(document.actionEvents) ? document.actionEvents : [];
  const resources = Array.isArray(document.mainScriptResources) ? document.mainScriptResources : [];
  const resourceDurations = resources.map((resource) => resource.duration).filter(Number.isFinite);
  const visibility = Array.isArray(document.visibilityEvents) ? document.visibilityEvents : [];
  return {
    pageKind: safePageKind(document.url),
    timeOrigin: safeNumber(document.timeOrigin),
    startedAt: safeNumber(document.startedAt),
    endedAt: safeNumber(document.endedAt),
    frameCount: Number.isFinite(document.frameCount) ? document.frameCount : 0,
    storedFrameCount: frames.length,
    omittedFrameCount: Number.isFinite(document.omittedFrameCount) ? document.omittedFrameCount : 0,
    firstFrameMs: times.length ? times[0] : null,
    lastFrameMs: times.length ? times[times.length - 1] : null,
    maxFrameGapMs: gaps.length ? Math.max(...gaps) : null,
    experienceRect: {
      samples: geometry.length,
      missingSamples: Math.max(0, frames.length - geometry.length),
      x: bounds("x"),
      y: bounds("y"),
      width: bounds("width"),
      height: bounds("height"),
      visibleSamples: geometry.filter((sample) =>
        sample.display !== "none" && sample.visibility === "visible" && Number(sample.opacity) > 0
      ).length
    },
    actionEvents: actionTypes.map((type) => ({
      type,
      count: events.filter((event) => event.type === type).length,
      atMs: events.filter((event) => event.type === type)
        .map((event) => event.at).filter(Number.isFinite),
      trusted: events.filter((event) => event.type === type)
        .map((event) => Boolean(event.trusted))
    })),
    visibilityEvents: visibility.slice(0, 32).map((event) => ({
      atMs: Number.isFinite(event.at) ? event.at : null,
      state: ["visible", "hidden", "prerender", "unloaded"].includes(event.state) ? event.state : "other"
    })),
    mainScriptResourceCount: resources.length,
    mainScriptMaxDurationMs: resourceDurations.length ? Math.max(...resourceDurations) : null,
    samplingCostTotalMs: Number.isFinite(document.samplingCostTotalMs) ? document.samplingCostTotalMs : 0,
    samplingCostMaxMs: Number.isFinite(document.samplingCostMaxMs) ? document.samplingCostMaxMs : 0,
    navigationPersistenceDurationMs: Number.isFinite(document.navigationPersistenceDurationMs)
      ? document.navigationPersistenceDurationMs : 0,
    resourceObserverError: Boolean(document.resourceObserverError),
    storageError: Boolean(document.storageError),
    hookError: Boolean(document.hookError)
  };
}

function safeSummary(record) {
  return {
    schema: "webkit-actionability-summary-r947-v1",
    runId: record.runId,
    runAttempt: record.runAttempt,
    mode: record.mode,
    project: record.project,
    sourceFile: record.sourceFile,
    line: record.line,
    column: record.column,
    title: record.identityTitle,
    retry: record.retry,
    workerIndex: record.workerIndex,
    parallelIndex: record.parallelIndex,
    status: record.status,
    sampled: record.sampled,
    omittedDocumentCount: Number.isInteger(record.browserObservation?.omittedDocumentCount) &&
      record.browserObservation.omittedDocumentCount >= 0
      ? record.browserObservation.omittedDocumentCount : 0,
    storageError: Boolean(record.browserObservation?.storageError),
    hookError: Boolean(record.browserObservation?.hookError),
    nodeWindow: record.nodeWindow ? {
      startedEpochMs: safeNumber(record.nodeWindow.startedEpochMs),
      startedMonotonicMs: safeNumber(record.nodeWindow.startedMonotonicMs),
      endedEpochMs: safeNumber(record.nodeWindow.endedEpochMs),
      endedMonotonicMs: safeNumber(record.nodeWindow.endedMonotonicMs),
      durationMs: safeNumber(record.nodeWindow.durationMs)
    } : null,
    observationError: Boolean(record.observationError),
    persistenceError: Boolean(record.persistenceError),
    documents: Array.isArray(record.browserObservation?.documents)
      ? record.browserObservation.documents.map(safeSummaryDocument) : []
  };
}
