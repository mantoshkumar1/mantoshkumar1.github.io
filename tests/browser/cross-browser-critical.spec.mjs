import { test, expect } from "@playwright/test";

// Only the local build and the controlled Ask response may be reached.
test.beforeEach(async ({ context, baseURL }) => {
  const localOrigin = new URL(baseURL).origin;
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin === localOrigin) return route.continue();
    return route.abort();
  });
});

test("recruiter path exposes résumé resources", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /View experience/ }).first().click();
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
