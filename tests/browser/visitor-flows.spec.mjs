import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const criticalPages = [
  ["home", "/", "Turn engineering friction into reusable systems"],
  ["experience", "/experience/", "14+ years across engineering environments"],
  ["projects", "/projects/", "Systems and tools I’ve built"],
  ["migration case study", "/projects/legacy-validation-framework-migration.html", "Migrating a legacy framework"],
  ["resume", "/resume/", "Mantosh Kumar"],
  ["contact", "/contact/", "Discuss a Staff or Principal Engineer role"]
];

async function expectNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const offenders = overflow > 1 ? await page.evaluate(() => [...document.querySelectorAll("body *")]
    .filter((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.right > document.documentElement.clientWidth + 1 || bounds.left < -1;
    })
    .slice(0, 8)
    .map((element) => `${element.tagName.toLowerCase()}.${element.className || ""}(${(element.textContent || "").trim().slice(0, 45)})`)) : [];
  expect(overflow, `page must not overflow the viewport horizontally; offenders: ${offenders.join(", ")}`).toBeLessThanOrEqual(1);
}

async function expectMainBelowHeader(page) {
  const positions = await page.evaluate(() => {
    const header = document.querySelector(".navbar")?.getBoundingClientRect();
    const main = document.querySelector("main")?.getBoundingClientRect();
    return { headerBottom: header?.bottom ?? 0, mainTop: main?.top ?? 0 };
  });
  expect(positions.mainTop).toBeGreaterThanOrEqual(positions.headerBottom - 1);
}

async function assertNoSeriousAccessibilityViolations(page, context = "page") {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations, `${context}: ${JSON.stringify(result.violations, null, 2)}`).toEqual([]);
  const accessibleNameResult = await new AxeBuilder({ page })
    .withRules(["label-content-name-mismatch"])
    .analyze();
  expect(
    accessibleNameResult.violations,
    `${context} accessible names: ${JSON.stringify(accessibleNameResult.violations, null, 2)}`
  ).toEqual([]);
}

test("critical pages remain visible, bounded, accessible, and reviewable", async ({ page }, testInfo) => {
  for (const [name, route, heading] of criticalPages) {
    await page.goto(route);
    await expect(page.locator("h1")).toContainText(heading);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ask Mantosh" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectMainBelowHeader(page);
    await assertNoSeriousAccessibilityViolations(page, `${name}-${testInfo.project.name}`);
    const screenshot = await page.screenshot({ fullPage: true, animations: "disabled" });
    await testInfo.attach(`${name}-${testInfo.project.name}`, { body: screenshot, contentType: "image/png" });
  }
});

test("appearance choices preserve the homepage hero and primary action", async ({ page }) => {
  await page.goto("/");
  for (const theme of ["light", "dark", "soft", "contrast"]) {
    await test.step(theme, async () => {
      await page.locator("#appearance-select").selectOption(theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      // Theme colors animate briefly. Audit the settled palette, not an
      // inaccessible-looking intermediate frame from the transition.
      await page.waitForTimeout(300);
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.getByRole("link", { name: /See projects/ })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await assertNoSeriousAccessibilityViolations(page, `${theme}-${test.info().project.name}`);
    });
  }
});

test("recruiter path connects home, experience, projects, resume, and contact", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /View experience/ }).first().click();
  await expect(page).toHaveURL(/\/experience\/$/);
  await page.getByRole("link", { name: /See projects/ }).last().click();
  await expect(page).toHaveURL(/\/projects\/$/);
  await page.getByRole("link", { name: /View experience/ }).last().click();
  await expect(page).toHaveURL(/\/experience\/$/);
  await page.getByRole("link", { name: /View résumé/ }).last().click();
  await expect(page).toHaveURL(/\/resume\/$/);
  await page.getByRole("link", { name: /Discuss a role/ }).first().click();
  await expect(page).toHaveURL(/\/contact\/$/);
});

test("project and insight cards expose their primary detail destinations", async ({ page }) => {
  await page.goto("/projects/");
  const projects = page.locator(".project-card");
  await expect(projects).toHaveCount(7);
  await expect(projects.first().locator("h3")).toHaveText("DogBuild");
  const projectDestinations = [];
  for (let index = 0; index < await projects.count(); index += 1) {
    await expect(projects.nth(index).locator(".project-detail-link")).toHaveAttribute("href", /.+/);
    projectDestinations.push(await projects.nth(index).locator(".project-detail-link").getAttribute("href"));
  }
  for (const destination of projectDestinations) {
    await page.goto(`/projects/${destination}`);
    await expect(page.locator(".project-question")).toContainText("This page answers:");
    for (const heading of ["Problem", "Challenge", "My Contribution", "Outcome", "Evidence"]) {
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    const decisions = page.locator(".engineering-decisions");
    await expect(decisions.getByRole("heading", { name: "Engineering Decisions" })).toBeVisible();
    expect(await decisions.locator("h3").count()).toBeGreaterThanOrEqual(3);
    const demonstrates = page.locator(".project-demonstrates");
    await expect(demonstrates.getByRole("heading", { name: "What This Project Demonstrates" })).toBeVisible();
    expect(await demonstrates.locator("h3").count()).toBeGreaterThanOrEqual(4);
    await expect(demonstrates.locator(".project-demonstrates-summary")).toBeVisible();
    await expect(page.locator(".project-reflection").getByRole("heading", { name: "Reflection" })).toBeVisible();
    expect(await page.locator(".project-evidence-list > div").count()).toBeGreaterThanOrEqual(2);
    const related = page.locator(".project-related");
    await expect(related.getByRole("heading", { name: "Continue Exploring" })).toBeVisible();
    await expect(related.locator("a")).toHaveCount(4);
    await expect(related).toContainText("Related Project");
    await expect(related).toContainText("Related Insight");
    await expect(related).toContainText("Engineering Principle");
    await expect(related).toContainText("Ask Mantosh");
  }
  await page.goto("/projects/");
  const photoSahiCard = projects.filter({ has: page.getByRole("heading", { name: "PhotoSahi", exact: true }) });
  await photoSahiCard.locator(".project-detail-link").click();
  await expect(page).toHaveURL(/\/projects\/photosahi\.html$/);

  await page.goto("/insights/");
  const firstInsight = page.locator(".insight-card").first();
  const destination = await firstInsight.locator("a").getAttribute("href");
  await firstInsight.click();
  await expect(page).toHaveURL(new RegExp(destination.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$"));
});

test("newsletter validation and résumé resources save visitors from dead ends", async ({ page }) => {
  await page.goto("/newsletter/");
  await page.getByRole("button", { name: "Subscribe" }).click();
  await expect(page.locator("#newsletter-email")).toBeFocused();
  expect(await page.locator("#newsletter-email").evaluate((input) => input.validity.valueMissing)).toBe(true);
  await expect(page).toHaveURL(/\/newsletter\/$/);

  await page.goto("/resume/");
  await expect(page.getByRole("link", { name: /View résumé PDF/ })).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: /Download résumé/ })).toHaveAttribute("download", "");
  await expect(page.getByRole("link", { name: /^LinkedIn/ })).toHaveAttribute("href", "https://www.linkedin.com/in/mantoshk/");
});

test("contact offers a working copy-email fallback", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/contact/");
  await page.getByRole("button", { name: "Copy email" }).click();
  await expect(page.locator("#copy-email-status")).toContainText("mantoshk234@gmail.com");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("mantoshk234@gmail.com");
});

test("Ask Mantosh opens with a compact, portfolio-wide welcome state", async ({ page }) => {
  let submittedQuestion = "";
  await page.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.route("https://ask-mantosh.mantoshk234.workers.dev/**", async (route) => {
    const request = JSON.parse(route.request().postData());
    submittedQuestion = request.question;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        answer: "Key published work includes:\n\n- **Validation Platform**: Centralized distributed validation and release evidence.",
        sources: [{ label: "Project: Validation Platform", title: "Validation Platform", category: "project", url: "/projects/validation-platform-optical-networking.html", summary: "Published project documentation." }],
        recommendations: [{ title: "Migration Case Study", category: "project", url: "/projects/legacy-validation-framework-migration.html" }, { title: "Engineering experience", category: "experience", url: "/experience/" }],
        followUpQuestions: ["How was cutover validated?", "What changed after migration?"],
        confidence: "high", success: true
      })
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ask Mantosh" }).click();

  const panel = page.locator("#ask-mantosh-panel");
  await expect(panel.getByRole("heading", { name: "Ask Mantosh" })).toBeVisible();
  await expect(panel.getByText("Explore my published engineering work and decisions.", { exact: true })).toBeVisible();
  await expect(panel.getByText("Grounded in published projects, case studies, and engineering notes.", { exact: true })).toHaveCount(0);
  await expect(panel.getByText("Published Engineering Knowledge", { exact: true })).toHaveCount(0);
  await expect(panel.getByText("Explore the evidence behind the work.", { exact: true })).toHaveCount(0);
  await expect(panel.locator(".ask-mantosh-chip")).toHaveCount(3);
  await expect(panel.getByText("Who are you?", { exact: true })).toHaveCount(0);
  await expect(panel.locator(".ask-mantosh-audience-chip")).toHaveCount(0);
  await expect(panel.locator("#ask-mantosh-input")).toHaveAttribute("placeholder", "Ask about my work...");

  await panel.locator("#ask-mantosh-send").click();
  await expect(panel.locator("#ask-mantosh-status")).toHaveText("Type a question first.");
  await expect(panel.locator(".ask-mantosh-message.user")).toHaveCount(0);
  await expect(panel.locator("#ask-mantosh-status")).toHaveText("", { timeout: 2500 });
  await panel.locator("#ask-mantosh-input").press("Enter");
  await expect(panel.locator("#ask-mantosh-status")).toHaveText("Type a question first.");

  await panel.locator("#ask-mantosh-input").fill("Hi");
  await panel.locator("#ask-mantosh-input").press("Enter");
  await expect.poll(() => submittedQuestion).toBe("Hi");
  await expect(panel.locator(".ask-mantosh-message.user")).toContainText("Hi");
  const answer = panel.locator(".ask-mantosh-message.assistant");
  await expect(answer.locator("strong", { hasText: "Validation Platform" })).toBeVisible();
  await expect(answer).not.toContainText("**Validation Platform**");
  await expect(answer.getByRole("heading", { name: "Related reading" })).toBeVisible();
  await expect(answer.locator(".ask-mantosh-reading-link")).toHaveCount(2);
  const nextQuestions = panel.locator("#ask-mantosh-suggestions");
  await expect(nextQuestions.getByText("Try asking next", { exact: true })).toHaveCount(0);
  await expect(nextQuestions.locator(".ask-mantosh-chip")).toHaveCount(1);
  await expect(nextQuestions.getByRole("button", { name: "How was cutover validated?" })).toBeVisible();
  await expect(answer.getByRole("heading", { name: "Grounded in" })).toBeVisible();
  await expect(answer.locator(".ask-mantosh-source")).toContainText("Project: Validation Platform");
  await nextQuestions.getByRole("button", { name: "How was cutover validated?" }).click();
  await expect.poll(() => submittedQuestion).toBe("How was cutover validated?");
  await expect(panel.locator(".ask-mantosh-message.user").last()).toContainText("How was cutover validated?");
});

test("Ask Mantosh prioritizes page-specific questions on project pages", async ({ page }) => {
  await page.goto("/projects/photosahi.html");
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  const suggestions = page.locator(".ask-mantosh-suggestions .ask-mantosh-chip");
  await expect(suggestions).toHaveText([
    "Why was PhotoSahi built without a backend?",
    "How does PhotoSahi protect privacy?",
    "How does browser-side image processing work?"
  ]);
});

test("Ask Mantosh preserves minimized history, exports it, and clears deliberately", async ({ page }) => {
  const longAnswer = `Opening Newsletter.\n\n${Array.from({ length: 18 }, (_, index) => `Paragraph ${index + 1} explains a published engineering lesson with enough detail to require scrolling.`).join("\n\n")}`;
  await page.route("https://ask-mantosh.mantoshk234.workers.dev/**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        answer: longAnswer, sources: [], followUpQuestions: ["How do I subscribe?", "Which project best demonstrates Mantosh's fit?"], suggestedQuestions: [], confidence: "high",
        action: { type: "navigate", destinationType: "newsletter", label: "Newsletter", url: "/newsletter/" }, success: true
      })
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  await page.locator("#ask-mantosh-input").fill("How do I subscribe?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator(".ask-mantosh-message.assistant")).toContainText("Opening Newsletter");
  await expect.poll(() => page.locator(".ask-mantosh-message.assistant").evaluate((answer) => {
    const messages = answer.closest(".ask-mantosh-messages");
    return Math.abs(answer.getBoundingClientRect().top - messages.getBoundingClientRect().top);
  })).toBeLessThanOrEqual(8);

  await page.getByRole("button", { name: /Minimize Ask Mantosh/ }).click();
  await expect(page.locator("#ask-mantosh-panel")).toBeHidden();
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  await expect(page.locator(".ask-mantosh-message.user")).toContainText("How do I subscribe?");
  await expect(page.locator("#ask-mantosh-suggestions").getByText("Try asking next", { exact: true })).toHaveCount(0);
  await expect(page.locator("#ask-mantosh-suggestions .ask-mantosh-chip")).toHaveCount(1);
  await expect(page.locator("#ask-mantosh-suggestions .ask-mantosh-chip")).toContainText("Which project best demonstrates Mantosh's fit?");
  await expect(page.locator("#ask-mantosh-suggestions .ask-mantosh-chip")).not.toContainText("How do I subscribe?");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export conversation/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^ask-mantosh-conversation-\d{4}-\d{2}-\d{2}\.txt$/);

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: /Close Ask Mantosh and clear/ }).click();
  await expect(page.locator("#ask-mantosh-panel")).toBeHidden();
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  await expect(page.getByText("Explore my published engineering work and decisions.", { exact: true })).toBeVisible();
  await expect(page.locator("#ask-mantosh-suggestions .ask-mantosh-chip")).toHaveCount(3);
  await expect(page.getByText("Who are you?", { exact: true })).toHaveCount(0);
  await expect(page.locator(".ask-mantosh-message")).toHaveCount(0);
});

test("Ask Mantosh explains why TXT export is temporarily unavailable", async ({ page }) => {
  let requests = 0;
  let releaseResponse;
  const responseReady = new Promise((resolve) => { releaseResponse = resolve; });
  await page.route("https://ask-mantosh.mantoshk234.workers.dev/**", async (route) => {
    requests += 1;
    await responseReady;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ answer: "## Answer\nA grounded answer.", sources: [], followUpQuestions: [], confidence: "high", success: true })
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  await page.locator("#ask-mantosh-input").fill("What work does Mantosh do?");
  await page.getByRole("button", { name: "Send message" }).click();

  const exportButton = page.locator("#ask-mantosh-export");
  await expect(exportButton).toBeVisible();
  await expect(exportButton).toHaveAttribute("aria-disabled", "true");
  await expect(exportButton).toHaveAttribute("title", "Available when the answer finishes.");
  await expect(exportButton).toHaveAttribute("aria-label", "Export conversation as TXT. Available when the answer finishes.");
  await exportButton.hover();
  await expect.poll(() => exportButton.evaluate((button) => getComputedStyle(button, "::after").opacity)).toBe("1");

  const input = page.locator("#ask-mantosh-input");
  await input.fill("What did Mantosh personally own?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#ask-mantosh-status")).toHaveText("Please wait for the current answer.");
  await expect(input).toHaveValue("What did Mantosh personally own?");
  await input.press("Enter");
  await expect(page.locator("#ask-mantosh-status")).toHaveText("Please wait for the current answer.");
  await expect(input).toHaveValue("What did Mantosh personally own?");
  await expect(page.locator(".ask-mantosh-message.user")).toHaveCount(1);

  releaseResponse();
  await expect(page.locator(".ask-mantosh-message.assistant")).toContainText("A grounded answer.");
  expect(requests).toBe(1);
  await expect(exportButton).toHaveAttribute("aria-disabled", "false");
  await expect(exportButton).toHaveAttribute("title", "Export visible conversation as TXT");
  await expect(exportButton).toHaveAttribute("aria-label", "Export conversation as TXT");
});

test("Ask Mantosh errors remain readable in every appearance mode", async ({ page }) => {
  let attempts = 0;
  await page.route("https://ask-mantosh.mantoshk234.workers.dev/**", async (route) => {
    attempts += 1;
    if (attempts > 1) {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ answer: "## Answer\nMantosh's published work supports this answer.", sources: [], followUpQuestions: [], confidence: "high", success: true })
      });
      return;
    }
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ success: false, error: { code: "invalid_model_response", message: "The AI service returned an invalid response." } })
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ask Mantosh" }).click();
  await page.locator("#ask-mantosh-input").fill("What are the hobbies of Mantosh?");
  await page.getByRole("button", { name: "Send message" }).click();

  const error = page.locator(".ask-mantosh-error");
  const userLabel = page.locator(".ask-mantosh-message.user header > span");
  await expect(error).toContainText("The AI service returned an invalid response.");
  await expect(error.getByRole("button", { name: "Try again" })).toBeVisible();
  for (const theme of ["light", "dark", "soft", "contrast"]) {
    await page.locator("#appearance-select").selectOption(theme);
    await page.waitForTimeout(300);
    await expect(error).toBeVisible();
    if (theme === "light") await expect(userLabel).toHaveCSS("color", "rgb(7, 95, 189)");
    if (theme === "soft") await expect(userLabel).toHaveCSS("color", "rgb(138, 75, 22)");
    await assertNoSeriousAccessibilityViolations(page, `Ask Mantosh error-${theme}-${test.info().project.name}`);
  }

  await error.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".ask-mantosh-message.user")).toHaveCount(1);
  await expect(page.locator(".ask-mantosh-message.assistant")).toHaveCount(1);
  await expect(page.locator(".ask-mantosh-message.assistant")).toContainText("Mantosh's published work supports this answer.");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export conversation/ }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  let transcript = "";
  for await (const chunk of stream) transcript += chunk.toString();
  expect(transcript).toContain("[Previous attempt failed: The AI service returned an invalid response.]");
  expect(transcript.match(/What are the hobbies of Mantosh\?/g)).toHaveLength(1);
});

const unrelatedRedirectAnswer = "I’m focused on Mantosh’s published engineering work. Ask about his experience, projects, decisions, or fit for an engineering problem.";
const unrelatedRedirect = {
  answer: unrelatedRedirectAnswer, sources: [], recommendations: [], followUpQuestions: [], suggestedQuestions: [], confidence: "low", success: true
};
const explicitPhotoFollowUp = "Why was PhotoSahi built without a backend?";
const groundedPhotoReply = {
  answer: "PhotoSahi runs in the browser.", sources: [{ title: "PhotoSahi", label: "PhotoSahi", url: "/projects/photosahi.html" }],
  recommendations: [], followUpQuestions: [explicitPhotoFollowUp], confidence: "high", success: true
};
const restoredConversationKey = "ask-mantosh-conversation-v1";

async function fulfillAskFixture(route, payload, streamed = false, done = true) {
  if (streamed) {
    await route.fulfill({ contentType: "text/event-stream", body: `event: metadata\ndata: ${JSON.stringify(payload)}\n\nevent: response.output_text.delta\ndata: ${JSON.stringify({ delta: payload.answer })}\n\n${done ? "event: done\ndata: {}\n\n" : ""}` });
  } else {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(payload) });
  }
}

async function openAskFixture(page) {
  await page.getByRole("button", { name: "Ask Mantosh", exact: true }).click();
}

async function submitAskFixture(page, question) {
  await page.locator("#ask-mantosh-input").fill(question);
  await page.getByRole("button", { name: "Send message" }).click();
}

test("skills grounding opens the published capabilities section", async ({ page, context }) => {
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "http://127.0.0.1:4173") await route.continue();
    else await route.abort();
  });
  await page.route("https://ask-mantosh.mantoshk234.workers.dev/**", (route) => fulfillAskFixture(route, {
    answer: "## Strongest documented capabilities\nPlatform engineering.",
    sources: [{ title: "Engineering Capabilities and Technical Skills", label: "Experience: Engineering Capabilities and Technical Skills", category: "experience", url: "/experience/#capabilities" }],
    success: true, confidence: "high"
  }, true));
  await page.goto("/");
  await openAskFixture(page);
  await submitAskFixture(page, "What are Mantosh's strongest technical skills?");
  const answer = page.locator(".ask-mantosh-message.assistant");
  await expect(answer.getByRole("heading", { name: "Grounded in" })).toBeVisible();
  const link = answer.locator(".ask-mantosh-source");
  await expect(link).toHaveAttribute("href", new URL("/experience/#capabilities", page.url()).href);
  const [destination] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  const expectedUrl = new URL("/experience/#capabilities", page.url()).href;
  const verifyLanding = async () => {
    await expect(destination).toHaveURL(expectedUrl);
    const target = destination.locator("#capabilities");
    await expect(target).toHaveCount(1);
    await expect(target).toBeVisible();
    await expect(target).toBeInViewport();
  };
  await verifyLanding();
  await destination.locator("#capabilities").evaluate((element) => { element.id = "removed-capabilities"; });
  await expect(verifyLanding()).rejects.toThrow();
  await destination.close();
});

async function latestStoredAssistant(page) {
  return page.evaluate((key) => JSON.parse(sessionStorage.getItem(key))?.messages.filter((message) => message.role === "assistant").at(-1), restoredConversationKey);
}

async function assertUnrelatedRedirectHistory(page, question, payload, streamed) {
  let calls = 0;
  await page.route("https://ask-mantosh.mantoshk234.workers.dev/**", async (route) => {
    calls += 1;
    await fulfillAskFixture(route, payload, streamed);
  });
  await page.goto("/");
  await openAskFixture(page);
  await submitAskFixture(page, question);
  const assistant = page.locator(".ask-mantosh-message.assistant");
  const suggestions = page.locator("#ask-mantosh-suggestions");
  await expect(assistant.locator(".ask-mantosh-answer")).toHaveText(unrelatedRedirectAnswer);
  await expect(page.locator("#ask-mantosh-messages")).toHaveAttribute("aria-busy", "false");
  await expect(assistant).toHaveCount(1);
  await expect(assistant.locator(".ask-mantosh-sources, .ask-mantosh-related, .ask-mantosh-response-meta")).toHaveCount(0);
  await expect(suggestions).toBeHidden();
  await expect(suggestions.locator(".ask-mantosh-chip")).toHaveCount(0);
  await expect.poll(() => latestStoredAssistant(page)).toMatchObject({ text: unrelatedRedirectAnswer, suppressFollowUps: true, followUps: [] });
  await page.reload();
  await openAskFixture(page);
  await expect(assistant.locator(".ask-mantosh-answer")).toHaveText(unrelatedRedirectAnswer);
  await expect(suggestions).toBeHidden();
  await expect(suggestions.locator(".ask-mantosh-chip")).toHaveCount(0);
  // A marked record must not revive suggestions even if old stored choices are present.
  await page.evaluate(({ key, followUp }) => {
    const snapshot = JSON.parse(sessionStorage.getItem(key));
    snapshot.messages.at(-1).followUps = [followUp];
    sessionStorage.setItem(key, JSON.stringify(snapshot));
  }, { key: restoredConversationKey, followUp: explicitPhotoFollowUp });
  await page.reload();
  await openAskFixture(page);
  await expect(assistant.locator(".ask-mantosh-answer")).toHaveText(unrelatedRedirectAnswer);
  await expect(assistant.locator(".ask-mantosh-sources, .ask-mantosh-related, .ask-mantosh-response-meta")).toHaveCount(0);
  await expect(suggestions).toBeHidden();
  await expect(suggestions.locator(".ask-mantosh-chip")).toHaveCount(0);
  expect(calls).toBe(1);
}

test("Ask Mantosh suppresses generated questions for marked deterministic JSON and restored history", async ({ page }) => {
  await assertUnrelatedRedirectHistory(page, "What is the weather on Mars?", { ...unrelatedRedirect, suppressFollowUps: true }, false);
});

test("Ask Mantosh suppresses generated questions for marked lexical SSE and restored history", async ({ page }) => {
  await assertUnrelatedRedirectHistory(page, "Explain quantum entanglement using simple physics examples", { ...unrelatedRedirect, suppressFollowUps: true, relevanceGate: { decision: "clearly_unrelated" } }, true);
});

test("Ask Mantosh suppresses generated questions for legacy lexical SSE and restored history", async ({ page }) => {
  await assertUnrelatedRedirectHistory(page, "Explain quantum entanglement using simple physics examples", { ...unrelatedRedirect, relevanceGate: { decision: "clearly_unrelated" } }, true);
});

test("Ask Mantosh preserves explicit, contextual, social and navigation follow-up controls", async ({ page }) => {
  const navigationFollowUp = "Which project best demonstrates Mantosh's fit?";
  const greetingFollowUp = "What projects has Mantosh published?";
  const cases = [
    ["How does PhotoSahi work?", groundedPhotoReply, explicitPhotoFollowUp],
    ["What is PhotoSahi?", { ...groundedPhotoReply, followUpQuestions: [] }, "What did Mantosh personally own?"],
    ["Hi", { ...unrelatedRedirect, answer: "Hi!", followUpQuestions: [greetingFollowUp], suppressFollowUps: "true" }, greetingFollowUp],
    ["How do I subscribe?", { ...unrelatedRedirect, answer: "Opening Newsletter.", followUpQuestions: ["How do I subscribe?", navigationFollowUp], action: { type: "navigate", destinationType: "newsletter", label: "Newsletter", url: "/newsletter/" } }, navigationFollowUp]
  ];
  let payload;
  await page.route("https://ask-mantosh.mantoshk234.workers.dev/**", (route) => fulfillAskFixture(route, payload));
  await page.goto("/");
  for (const [question, response, followUp] of cases) {
    payload = response;
    await page.evaluate((key) => sessionStorage.removeItem(key), restoredConversationKey);
    await page.reload();
    await openAskFixture(page);
    await submitAskFixture(page, question);
    const assistant = page.locator(".ask-mantosh-message.assistant");
    const suggestions = page.locator("#ask-mantosh-suggestions");
    await expect(assistant.locator(".ask-mantosh-answer")).toHaveText(response.answer);
    await expect(page.locator("#ask-mantosh-messages")).toHaveAttribute("aria-busy", "false");
    await expect(suggestions).toBeVisible();
    await expect(suggestions.locator(".ask-mantosh-chip")).toHaveCount(1);
    await expect(suggestions.locator(".ask-mantosh-chip")).toContainText(followUp);
    await expect.poll(async () => (await latestStoredAssistant(page))?.followUps[0]).toBe(followUp);
    if (response.action) {
      await expect(assistant.getByRole("link", { name: "Open Newsletter" })).toHaveAttribute("href", new URL("/newsletter/", page.url()).href);
      await expect(assistant.locator(".ask-mantosh-related")).toBeVisible();
    }
    // Pre-marker sessions with useful choices remain valid.
    await page.evaluate((key) => {
      const snapshot = JSON.parse(sessionStorage.getItem(key));
      delete snapshot.messages.at(-1).suppressFollowUps;
      sessionStorage.setItem(key, JSON.stringify(snapshot));
    }, restoredConversationKey);
    await page.reload();
    await openAskFixture(page);
    await expect(suggestions).toBeVisible();
    await expect(suggestions.locator(".ask-mantosh-chip")).toContainText(followUp);
  }
});

test("Ask Mantosh keeps a marked interrupted reply hidden and clears suppression on retry", async ({ page }) => {
  let calls = 0;
  await page.route("https://ask-mantosh.mantoshk234.workers.dev/**", (route) => {
    calls += 1;
    return calls === 1
      ? fulfillAskFixture(route, { ...unrelatedRedirect, suppressFollowUps: true }, true, false)
      : fulfillAskFixture(route, groundedPhotoReply);
  });
  await page.goto("/");
  await openAskFixture(page);
  await submitAskFixture(page, "What is PhotoSahi?");
  const error = page.locator(".ask-mantosh-error");
  const suggestions = page.locator("#ask-mantosh-suggestions");
  await expect(error).toContainText("The response stream was interrupted.");
  await expect(suggestions).toBeHidden();
  await expect.poll(() => latestStoredAssistant(page)).toMatchObject({ suppressFollowUps: true, followUps: [], error: "The response stream was interrupted." });
  await page.reload();
  await openAskFixture(page);
  await expect(error).toContainText("The response stream was interrupted.");
  await expect(suggestions).toBeHidden();
  await error.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".ask-mantosh-message.user")).toHaveCount(1);
  await expect(page.locator(".ask-mantosh-message.assistant")).toHaveCount(1);
  await expect(page.locator(".ask-mantosh-answer")).toHaveText(groundedPhotoReply.answer);
  await expect(error).toHaveCount(0);
  await expect(suggestions).toBeVisible();
  await expect(suggestions.locator(".ask-mantosh-chip")).toContainText(explicitPhotoFollowUp);
  await expect.poll(async () => (await latestStoredAssistant(page))?.followUps).toEqual([explicitPhotoFollowUp]);
  expect((await latestStoredAssistant(page)).suppressFollowUps).not.toBe(true);
  await expect(page.getByRole("button", { name: /Export conversation/ })).toHaveAttribute("aria-disabled", "false");
  expect(calls).toBe(2);
});
