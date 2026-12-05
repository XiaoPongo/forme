import { expect, test } from "@playwright/test";

const ROUTES: Array<{ path: string; heading: string }> = [
  // Fresh visitor: the home h1 is the brand header (onboarded users see "Ready to train, <name>?").
  { path: "/", heading: "FORME" },
  { path: "/onboarding", heading: "Let us set up your training." },
  { path: "/workouts", heading: "Workouts" },
  { path: "/exercises", heading: "Exercises" },
  { path: "/progress", heading: "Progress" },
  { path: "/activity", heading: "Activity" },
  { path: "/profile", heading: "Profile" },
  { path: "/settings", heading: "Settings" },
];

test.describe("all routes load", () => {
  for (const { path, heading } of ROUTES) {
    test(`GET ${path} renders the expected page`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
    });
  }

  test("unknown routes render the 404 page", async ({ page }) => {
    await page.goto("/no-such-page");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("does not exist");
  });
});
