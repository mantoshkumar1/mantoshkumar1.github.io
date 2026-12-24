import { test, expect } from "@playwright/test";

async function clickWithFailureSample(locator, testInfo) {
  const timeline = {
    name: "recruiter-first-click-observer",
    sampling: "read-only target and ancestor geometry/animation state",
    sampleLimit: 32,
    byteLimit: 16 * 1024,
    samples: [],
    omissions: [],
    observerError: null
  };
  const sampleBytes = 15 * 1024;

  async function capture(phase, settlement) {
    if (timeline.samples.length >= timeline.sampleLimit) return false;
    const read = locator.evaluate((target) => {
      const rounded = (value) => Math.round(value * 10) / 10;
      const nodes = [];
      let element = target;
      for (let depth = 0; element && depth < 5; depth++, element = element.parentElement) {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        nodes.push([
          element.tagName.slice(0, 12),
          String(element.className ?? "").slice(0, 32),
          [rect.x, rect.y, rect.width, rect.height].map(rounded),
          style.animationName.slice(0, 32),
          style.animationPlayState.slice(0, 16),
          style.animationDuration.slice(0, 24)
        ]);
      }
      return {
        elapsedMs: Math.round(performance.now()),
        reducedMotion: typeof matchMedia === "function"
          ? matchMedia("(prefers-reduced-motion: reduce)").matches : null,
        nodes
      };
    }, undefined, { timeout: 250 }).then(
      (sample) => ({ kind: "sample", sample }),
      (error) => ({ kind: "error", error })
    );
    const result = settlement
      ? await Promise.race([read, settlement.then(() => ({ kind: "settled" }))])
      : await read;
    if (result.kind === "settled") return false;
    if (result.kind === "error") {
      timeline.observerError = String(result.error?.message ?? result.error).slice(0, 240);
      timeline.omissions.push(`${phase} sample unavailable`);
      return false;
    }

    const next = { phase, ...result.sample };
    const candidate = { ...timeline, samples: [...timeline.samples, next] };
    if (Buffer.byteLength(JSON.stringify(candidate), "utf8") > sampleBytes) {
      timeline.omissions.push(`${phase} sample omitted at the 16 KiB payload limit`);
      return false;
    }
    timeline.samples.push(next);
    return true;
  }

  // Capture a baseline before starting the original action. Failure here is
  // recorded and never prevents the click from running once as before.
  await capture("before-click", null);

  // Preserve the original locator, options/defaults and single click call.
  const clickPromise = locator.click();
  let settled = false;
  const settlement = clickPromise.then(
    () => { settled = true; return { ok: true }; },
    (error) => { settled = true; return { ok: false, error }; }
  );

  while (!settled && timeline.samples.length < timeline.sampleLimit) {
    const waitResult = await Promise.race([
      settlement.then((outcome) => ({ kind: "settled", outcome })),
      new Promise((resolve) => setTimeout(() => resolve({ kind: "interval" }), 150))
    ]);
    if (waitResult.kind === "settled") break;
    if (!await capture("during-click", settlement)) break;
    if (!settled && timeline.samples.length >= timeline.sampleLimit) {
      timeline.omissions.push("sample limit reached before click settlement");
      break;
    }
  }
  const outcome = await settlement;
  timeline.clickOutcome = outcome.ok ? "fulfilled" : "rejected";
  if (!outcome.ok) {
    timeline.clickError = String(outcome.error?.message ?? outcome.error).slice(0, 240);
  }

  try {
    const json = JSON.stringify(timeline);
    if (Buffer.byteLength(json, "utf8") > 16 * 1024) {
      throw new Error("Observer payload exceeded 16 KiB after metadata");
    }
    await testInfo.attach("recruiter-first-click-observer", {
      body: Buffer.from(json), contentType: "application/json"
    });
  } catch (diagnosticError) {
    timeline.omissions.push("observer attachment unavailable");
    try {
      console.warn("recruiter-first-click-observer UNAVAILABLE:", diagnosticError);
    } catch {}
  }

  if (outcome.ok) return;

  try {
    const sample = await locator.evaluate((target) => {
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
    const json = JSON.stringify(sample);
    if (Buffer.byteLength(json, "utf8") > 16 * 1024) {
      throw new Error("Diagnostic sample exceeds 16 KiB");
    }
    await testInfo.attach("recruiter-first-click-post-failure", {
      body: Buffer.from(json), contentType: "application/json"
    });
  } catch (diagnosticError) {
    // A secondary diagnostic failure must never replace the click error.
    try {
      console.warn("recruiter-first-click-post-failure UNAVAILABLE:", diagnosticError);
    } catch {}
  }
  throw outcome.error;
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
