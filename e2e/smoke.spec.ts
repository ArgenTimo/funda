import { expect, test } from "@playwright/test";

import en from "../messages/en.json" with { type: "json" };
import es from "../messages/es.json" with { type: "json" };

test.describe("locale routing", () => {
  test("the root redirects to the browser language", async ({ browser }) => {
    const context = await browser.newContext({ locale: "es-AR", extraHTTPHeaders: { "accept-language": "es-AR,es;q=0.9" } });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/es$/);
    await context.close();
  });

  test("the root falls back to English", async ({ browser }) => {
    const context = await browser.newContext({ locale: "de-DE", extraHTTPHeaders: { "accept-language": "de-DE,de;q=0.9" } });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);
    await context.close();
  });

  for (const [locale, messages] of [["en", en], ["es", es]] as const) {
    test(`/${locale} renders in ${locale}, left to right`, async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.home.title);
      await expect(page.getByText(messages.home.tagline)).toBeVisible();
      await expect(page).toHaveTitle(messages.meta.title);
      // No raw message key such as "home.tagline" leaks into the page.
      const text = await page.locator("body").innerText();
      expect(text).not.toMatch(/\b(meta|home|footer|theme|notFound)\.[a-zA-Z]+\b/);
    });
  }

  test("the language switcher keeps the page and changes the locale", async ({ page }) => {
    await page.goto("/en");
    await page.getByRole("navigation", { name: en.footer.language }).getByRole("link", { name: "Español" }).click();
    await expect(page).toHaveURL(/\/es$/);
    await expect(page.getByText(es.home.tagline)).toBeVisible();
    // The choice sticks: the root now goes to Spanish even for an English browser.
    await page.goto("/");
    await expect(page).toHaveURL(/\/es$/);
  });

  test("an unknown path shows the localized not-found page", async ({ page }) => {
    const response = await page.goto("/es/no-such-page");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: es.notFound.title })).toBeVisible();
    await expect(page.getByText(es.notFound.lead)).toBeVisible();
    await expect(page).toHaveTitle(es.notFound.title);
    await page.getByRole("link", { name: es.notFound.home }).click();
    await expect(page).toHaveURL(/\/es$/);
  });
});

test.describe("theme", () => {
  test("defaults to the system theme", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await expect(page.getByRole("button", { name: en.theme.system })).toHaveAttribute("aria-pressed", "true");
  });

  test("follows the system colour scheme while on system", async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: "dark" });
    const page = await context.newPage();
    await page.goto("/en");
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await context.close();

    const lightContext = await browser.newContext({ colorScheme: "light" });
    const lightPage = await lightContext.newPage();
    await lightPage.goto("/en");
    const lightBackground = await lightPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await lightContext.close();

    expect(background).not.toBe(lightBackground);
  });

  test("a chosen theme applies at once and survives a reload", async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: "light" });
    const page = await context.newPage();
    await page.goto("/en");
    const lightBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    await page.getByRole("button", { name: en.theme.dark }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("button", { name: en.theme.dark })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(lightBackground);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    // The cookie is site-wide: the Spanish page opens dark too.
    await page.goto("/es");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("button", { name: es.theme.dark })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: es.theme.system }).click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await context.close();
  });
});
