import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * Phase 2 — exercise catalogue: import workflow, library browsing and the
 * offline media cache. The RepDB source is mocked at the window.fetch level
 * (see fixtures/repdb-mock.js for why route interception is not used).
 */

async function mockRepdbSource(context: BrowserContext): Promise<void> {
  await context.addInitScript({ path: "tests/e2e/fixtures/repdb-mock.js" });
}

/** Disable Chromium's HTTP cache so offline assertions exercise ONLY the service worker. */
async function disableHttpCache(page: Page, context: BrowserContext): Promise<void> {
  const client = await context.newCDPSession(page);
  await client.send("Network.enable");
  await client.send("Network.setCacheDisabled", { cacheDisabled: true });
}

/** Wait until the service worker controls the page — only controlled navigations are cached. */
async function waitForControlled(page: Page): Promise<void> {
  await expect
    .poll(async () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 20_000,
    })
    .toBe(true);
}

async function importCatalogue(page: Page): Promise<void> {
  await page.goto("/exercises");
  const importButton = page.getByRole("button", { name: /Import exercise library/ });
  await expect(importButton).toBeVisible();
  await importButton.click();
  await expect(page.getByText("Catalogue imported")).toBeVisible({ timeout: 20_000 });
}

test.describe("Exercise catalogue (Phase 2)", () => {
  test("one-tap import populates the library and persists across reloads", async ({
    page,
    context,
  }) => {
    await mockRepdbSource(context);

    await importCatalogue(page);

    await expect(page.getByText(/10 exercises · 8 images/)).toBeVisible();
    await expect(page.getByRole("link", { name: /Ab Wheel Rollout/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Air Squat/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Burpee/ })).toBeVisible();
    // Required attribution is visible on the library.
    await expect(page.getByText(/Exercise data.*RepDB/).first()).toBeVisible();

    // The import persists — a fresh load shows the status card, not the hero.
    await page.reload();
    await expect(page.getByText("Catalogue imported")).toBeVisible();
    await expect(page.getByRole("button", { name: /Refresh catalogue/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Import exercise library/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Air Squat/ })).toBeVisible();
  });

  test("search and filters narrow the library", async ({ page, context }) => {
    await mockRepdbSource(context);

    await importCatalogue(page);

    // Name search
    await page.getByLabel("Search exercises").fill("squat");
    await expect(page.getByRole("link", { name: /Air Squat/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Ab Wheel Rollout/ })).toHaveCount(0);
    await page.getByLabel("Search exercises").fill("");

    // Category filter
    await page.getByLabel("Filter by category").selectOption({ label: "Cardio" });
    await expect(page.getByRole("link", { name: /Burpee/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Air Squat/ })).toHaveCount(0);

    // Clear restores the full list
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByRole("link", { name: /Ab Wheel Rollout/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Air Squat/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Burpee/ })).toBeVisible();
  });

  test("detail view caches images for offline use and keeps attribution visible", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await mockRepdbSource(context);

    await importCatalogue(page);
    // The SW must CONTROL the page before this navigation — an uncontrolled
    // document load is never put into the pages cache and the offline reload
    // below would serve /~offline. (The import can finish before the worker
    // activates, so this wait removes the race.)
    await waitForControlled(page);
    // Fresh DOCUMENT load of the detail URL (a client-side Link navigation
    // never puts the document into the SW pages cache — only document
    // navigations are cached, see cache-policy.ts).
    await page.goto("/exercises/air-squat");

    await expect(page.getByRole("heading", { name: "Air Squat" })).toBeVisible();
    // Required attribution on the exercise view (images + data).
    await expect(page.getByText(/Images: Exercise image data by RepDB/)).toBeVisible();
    await expect(page.getByText(/Exercise data by RepDB/).first()).toBeVisible();
    await expect(page.getByText("Squat until thighs are parallel.")).toBeVisible();

    // The lazy media workflow completes → the offline indicator appears.
    await expect(page.getByText("Available offline").first()).toBeVisible({ timeout: 20_000 });

    // Offline: the SW serves the visited page (pages cache) AND the images
    // (media cache), with the browser HTTP cache disabled.
    await disableHttpCache(page, context);
    await context.setOffline(true);
    await page.reload();

    await expect(page.getByRole("heading", { name: "Air Squat" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText("Available offline").first()).toBeVisible({ timeout: 20_000 });
    const naturalWidth = await page
      .locator("img")
      .first()
      .evaluate((el) => (el as HTMLImageElement).naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);

    await context.setOffline(false);
  });
});
