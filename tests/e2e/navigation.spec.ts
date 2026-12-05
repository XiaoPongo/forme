import { expect, test } from "@playwright/test";
import { NAV_ITEMS } from "./helpers/nav";

test.describe("navigation", () => {
  test("mobile bottom nav navigates between pages", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto("/");
    const bottomNav = page.getByRole("navigation", { name: "Bottom navigation" });
    await expect(bottomNav).toBeVisible();

    for (const item of NAV_ITEMS.filter((n) => n.primary && n.href !== "/")) {
      await bottomNav.getByRole("link", { name: item.label }).click();
      await expect(page).toHaveURL(new RegExp(item.href.replace("/", "\\/") + "$"));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  test("active item is marked with aria-current", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto("/workouts");
    await expect(
      page.getByRole("navigation", { name: "Bottom navigation" }).getByRole("link", { name: "Workouts" }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("desktop sidebar shows all routes and navigates", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const sidebar = page.getByRole("navigation", { name: "Primary" });
    await expect(sidebar).toBeVisible();

    await sidebar.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await sidebar.getByRole("link", { name: "Exercises" }).click();
    await expect(page).toHaveURL(/\/exercises$/);
  });

  test("skip-to-content link is present", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('a[href="#main-content"]')).toBeAttached();
  });
});
