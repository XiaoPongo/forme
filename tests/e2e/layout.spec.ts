import { expect, test } from "@playwright/test";

const ROUTES = ["/", "/onboarding", "/workouts", "/exercises", "/progress", "/activity", "/profile", "/settings"];

test.describe("layout integrity", () => {
  test("mobile (375px): no horizontal overflow on any route", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    for (const route of ROUTES) {
      await page.goto(route);
      const overflow = await page.evaluate(() => {
        const el = document.scrollingElement ?? document.documentElement;
        return el.scrollWidth - el.clientWidth;
      });
      expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(1);
    }
  });

  test("mobile: bottom nav visible, desktop sidebar hidden", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Bottom navigation" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeHidden();
  });

  test("desktop (1440px): sidebar visible with all routes, bottom nav hidden", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Primary" });
    await expect(nav).toBeVisible();
    for (const label of ["Home", "Workouts", "Exercises", "Progress", "Activity", "Profile", "Settings"]) {
      await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("navigation", { name: "Bottom navigation" })).toBeHidden();
  });

  test("empty states are intentional (no fake data anywhere)", async ({ page }) => {
    // The shipped, honest empty states for a fresh visitor (no onboarding).
    await page.goto("/workouts");
    await expect(page.getByText("Set up FORME first")).toBeVisible();
    await page.goto("/progress");
    await expect(page.getByText("No logged sets yet")).toBeVisible();
    await page.goto("/activity");
    await expect(page.getByText("No profile yet")).toBeVisible();
  });
});
