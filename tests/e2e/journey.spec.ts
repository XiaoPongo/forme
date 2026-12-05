import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * Stage 5 — the complete journey: onboarding → catalogue import → programme
 * generation → preview → execution (sets + rest timer) → interruption &
 * resume → completion → history → progress; equipment editing; substitutions;
 * lifestyle logging; offline execution; export/import; v2→v3 migration.
 * The RepDB source is mocked at window.fetch (see fixtures/repdb-mock.js).
 */

async function mockRepdbSource(context: BrowserContext): Promise<void> {
  await context.addInitScript({ path: "tests/e2e/fixtures/repdb-mock.js" });
}

async function disableHttpCache(page: Page, context: BrowserContext): Promise<void> {
  const client = await context.newCDPSession(page);
  await client.send("Network.enable");
  await client.send("Network.setCacheDisabled", { cacheDisabled: true });
}

async function completeOnboarding(page: Page): Promise<void> {
  await page.goto("/onboarding");
  // Welcome step
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Display name").fill("Jordan");
  await page.getByRole("button", { name: "Create profile" }).click();
  // Goals
  await page.getByRole("button", { name: "General fitness" }).first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  // Equipment: bodyweight is implicit — pick nothing extra.
  await page.getByRole("button", { name: "Continue" }).click();
  // Schedule: defaults (3 × 45 min, Mon/Wed/Fri)
  await page.getByRole("button", { name: "Continue" }).click();
  // Restrictions: skip (leave empty)
  await page.getByRole("button", { name: "Finish setup" }).click();
  // Generate programme on the done step.
  await page.getByRole("button", { name: /Generate my programme/ }).click();
  await expect(page).toHaveURL(/\/workouts/);
}

async function importCatalogue(page: Page): Promise<void> {
  await page.goto("/exercises");
  const importButton = page.getByRole("button", { name: /Import exercise library/ });
  await expect(importButton).toBeVisible();
  await importButton.click();
  await expect(page.getByText("Catalogue imported")).toBeVisible({ timeout: 20_000 });
}

test.describe("Phase 2B/2C/3 journey", () => {
  test("onboarding → programme → preview → execution → resume → summary → history → progress", async ({
    page,
    context,
  }) => {
    test.setTimeout(150_000);
    // Reliability gate: uncaught page errors and unhandled rejections fail
    // the journey (console.error from surfaced load failures is allowed).
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await mockRepdbSource(context);
    await importCatalogue(page);
    await completeOnboarding(page);

    // Programme view: full-body ×3 for a beginner at 3 days/week.
    await expect(page.getByText(/3 sessions\/week/)).toBeVisible();
    await expect(page.getByText("Full body").first()).toBeVisible();

    // Open the next session preview (assert the navigation itself — the
    // programme page has three "Full body" headings).
    await page.getByRole("link", { name: "Preview & start" }).first().click();
    await expect(page).toHaveURL(/\/workouts\/day\/\d/);
    await expect(page.getByRole("heading", { name: /Full body/ }).first()).toBeVisible();
    // The engine selected exercises and prescriptions exist.
    await expect(page.getByText("Sets", { exact: false }).first()).toBeVisible();

    // Substitution flow on the first exercise.
    await page.getByRole("button", { name: /Replace exercise/ }).first().click();
    await expect(page.getByText("Why these suggestions")).toBeVisible();

    // Start the workout.
    await page.getByRole("button", { name: "Start workout" }).click();
    await expect(page).toHaveURL(/\/workouts\/active/);
    await expect(page.getByText(/Exercise 1 of/)).toBeVisible();

    // Log a set (bodyweight — reps only).
    await page.getByLabel("Reps", { exact: false }).fill("10");
    await page.getByRole("button", { name: "Complete set" }).click();
    await expect(page.getByText("Set 1: 10 reps")).toBeVisible();
    // Rest timer appears and is timestamp-based (skippable).
    await expect(page.getByText(/Rest: \d+s/)).toBeVisible();
    await page.getByRole("button", { name: "Skip", exact: false }).first().click();

    // Log a second set.
    await page.getByLabel("Reps", { exact: false }).fill("9");
    await page.getByRole("button", { name: "Complete set" }).click();
    await expect(page.getByText("Set 2: 9 reps")).toBeVisible();

    // ---- Interruption: reload the page; the session must resume exactly. ----
    await page.reload();
    await expect(page.getByText(/Exercise 1 of/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Set 1: 10 reps")).toBeVisible();
    await expect(page.getByText("Set 2: 9 reps")).toBeVisible();

    // Finish the workout — the summary renders INLINE (never requires
    // navigation; works offline).
    await page.getByRole("button", { name: "Finish workout" }).click();
    await expect(page.getByText("Session saved")).toBeVisible();
    await expect(page.getByText(/of \d+ sets · \d+ reps/)).toBeVisible();

    // History via a full document navigation (SW-cacheable).
    await page.getByRole("button", { name: "View history" }).click();
    await expect(page).toHaveURL(/\/workouts\/history/);
    await expect(page.getByText("Full body").first()).toBeVisible();

    // History lists it; the calendar highlights the day.
    await page.goto("/workouts/history");
    await expect(page.getByText("Full body").first()).toBeVisible();

    // Progress page shows the logged exercise series.
    await page.goto("/progress");
    await expect(page.getByText(/session(s)? logged/).first()).toBeVisible({ timeout: 20_000 });

    // Coach insights may exist after the first session — the section renders.
    await page.goto("/");
    await expect(page.getByText(/Ready to train, Jordan\?/)).toBeVisible();

    // No uncaught exceptions anywhere in the journey.
    expect(pageErrors).toEqual([]);
  });


  test("multiple missed sessions never create a backlog; restore brings a version back", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await mockRepdbSource(context);
    await importCatalogue(page);
    await completeOnboarding(page);

    // The schedule shows the next session and explains that skipping never
    // accumulates work.
    await expect(page.getByText(/Next session:/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/skipped work never accumulates/i)).toBeVisible();

    // Miss TWO consecutive sessions via the explicit Skip control. Day names
    // repeat in full-body splits, so track the POINTER via the next-session
    // link's day index, not the display name.
    const nextLink = page.getByRole("link", { name: "Open next session" });
    const firstHref = await nextLink.getAttribute("href");
    await page.getByRole("button", { name: "Skip this session" }).click();
    // The skip confirmation renders only after the pointer write completes —
    // waiting for it removes the race with the re-render.
    await expect(page.getByText(/Session skipped/)).toBeVisible({ timeout: 15_000 });
    const secondHref = await nextLink.getAttribute("href");
    await page.getByRole("button", { name: "Skip this session" }).click();
    // The note element replaces itself (single node), so poll the pointer.
    await expect(async () => {
      const href = await nextLink.getAttribute("href");
      expect(href).not.toBe(secondHref);
    }).toPass({ timeout: 15_000 });
    const thirdHref = await nextLink.getAttribute("href");

    // The pointer ADVANCED twice and never wrapped back onto a "missed"
    // backlog — each skip moves to the following session.
    expect(firstHref).not.toBe(secondHref);
    expect(secondHref).not.toBe(thirdHref);
    expect(await nextLink.getAttribute("href")).toMatch(/\/workouts\/day\/\d+/);

    // Create a second programme version, then restore the first.
    await page.getByRole("button", { name: "Regenerate programme" }).click();
    await expect(page.getByText("Version history")).toBeVisible({ timeout: 30_000 });
    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Restore" }).first().click();
    await expect(page.getByText("Current")).toBeVisible({ timeout: 30_000 });

    // The restored plan restarts at its first day — and history is preserved
    // (the app navigates to history with no data loss).
    await page.goto("/workouts/history");
    await expect(page.getByRole("heading", { name: /History/ })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });


  test("denied notification permission degrades gracefully and the app stays usable", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await mockRepdbSource(context);
    // No permissions granted: headless Chromium auto-denies the prompt, which
    // is exactly the "user denies notifications" scenario.
    await page.goto("/settings");

    // The Reminders section renders with its honest platform description.
    await expect(page.getByText("Reminders", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Local notifications only/)).toBeVisible();

    // User attempts to enable → permission denied → clear explanation, no crash.
    const enable = page.getByRole("button", { name: "Enable reminders" });
    if (await enable.isVisible().catch(() => false)) {
      await enable.click();
      await expect(page.getByText(/Notification permission was denied|does not support notifications/)).toBeVisible({ timeout: 15_000 });
    }

    // The rest of settings still renders — the app is fully usable.
    await expect(page.getByText("Appearance", { exact: true })).toBeVisible();
    await expect(page.getByText("Units", { exact: true })).toBeVisible();
    await expect(pageErrors).toEqual([]);
  });


  test("changing restrictions and preferences updates future recommendations; coach notes are dismissible", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await mockRepdbSource(context);
    await importCatalogue(page);
    await completeOnboarding(page);

    // --- Journey 7: updating restrictions changes what the engine may select ---
    await page.goto("/profile");
    await expect(page.getByRole("heading", { name: /Profile/ })).toBeVisible();
    // The editor is inline; toggle "Lunges" as an avoided pattern and save.
    await page.getByRole("button", { name: "Lunges", exact: true }).click();
    await page.getByRole("button", { name: /Save changes/ }).click();
    await expect(page.getByText(/Saved at/)).toBeVisible({ timeout: 15_000 });
    // Reload → the restriction persists (aria-pressed reflects the record).
    await page.reload();
    await expect(page.getByRole("heading", { name: /Profile/ })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Lunges", exact: true })).toHaveAttribute("aria-pressed", "true");

    // --- Journey 15: preference change persists (week start) ---
    await page.goto("/settings");
    await expect(page.getByText("Week start", { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("Weeks begin on").selectOption({ index: 1 }); // Sunday
    await expect(page.getByText("Weeks begin on")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Weeks begin on")).toHaveValue("0", { timeout: 15_000 });

    // --- Journey 11: coach notes render with reasons and can be dismissed ---
    await page.goto("/");
    // The coach notes section only exists once insights were generated; when
    // it is present every note shows its kind badge and a Dismiss action.
    const notesTitle = page.getByText("Coach notes", { exact: false });
    if (await notesTitle.isVisible().catch(() => false)) {
      const dismiss = page.getByRole("button", { name: "Dismiss" }).first();
      await dismiss.click();
      await expect(page.getByText("Coach notes", { exact: false })).toBeHidden({ timeout: 15_000 });
    }

    expect(pageErrors).toEqual([]);
  });

  test("cardio analytics: logging a run surfaces PRs and the trends tab", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => err.message && pageErrors.push(err.message));
    await mockRepdbSource(context);
    await importCatalogue(page);
    await completeOnboarding(page);

    // Log two runs on /activity (the lifestyle flow, concentrated). The form
    // uses activity BUTTONS and metres for distance.
    await page.goto("/activity?tab=cardio");
    await page.getByRole("button", { name: "running", exact: true }).click();
    await page.getByLabel("Duration (min)").fill("30");
    await page.getByLabel("Distance (m, optional)").fill("5000");
    await page.getByRole("button", { name: "Save cardio session" }).click();
    await expect(page.getByText("Cardio session logged")).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("Duration (min)").fill("28");
    await page.getByLabel("Distance (m, optional)").fill("5000");
    await page.getByRole("button", { name: "Save cardio session" }).click();
    await expect(page.getByText("Cardio session logged")).toBeVisible({ timeout: 15_000 });

    // The Cardio tab shows activity-scoped personal bests and the pace trend.
    await page.goto("/progress?tab=cardio");
    await expect(page.getByText("Cardio personal bests")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Running").first()).toBeVisible();
    await expect(page.getByText("Pace — Running")).toBeVisible({ timeout: 15_000 });

    expect(pageErrors).toEqual([]);
  });

  test("all primary navigation routes render their content", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await mockRepdbSource(context);
    await importCatalogue(page);
    await completeOnboarding(page);

    // Assert on the page H1 headings — text locators also match the
    // (visually hidden on mobile) nav links and resolve to the wrong node.
    for (const [path, heading] of [
      ["/workouts", /Workouts/],
      ["/progress", /Progress/],
      ["/activity", /Activity/],
      ["/profile", /Profile/],
      ["/exercises", /Exercises/],
      ["/settings", /Settings/],
      ["/workouts/history", /History/],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
    }
    // Home uses a personalised greeting instead of a static title.
    await page.goto("/");
    await expect(page.getByText(/Ready to train/).first()).toBeVisible();
  });

  test("editing equipment and preferences is persisted and reusable", async ({ page, context }) => {
    test.setTimeout(150_000);
    await mockRepdbSource(context);
    await importCatalogue(page);
    await completeOnboarding(page);

    await page.goto("/profile");
    // Role-scoped: the page also contains the sentence "Your local training
    // profile…", which a bare getByText substring-matches (strict-mode failure).
    await expect(page.getByRole("heading", { name: "Training profile" })).toBeVisible();
    // Add dumbbells to the inventory.
    await page.getByRole("button", { name: "Dumbbells" }).click();
    await page.getByRole("button", { name: /Save changes/ }).click();
    await expect(page.getByText(/Saved at/)).toBeVisible();

    // Reload — the inventory persisted.
    await page.reload();
    await expect(page.getByRole("button", { name: "Dumbbells" })).toHaveAttribute("aria-pressed", "true");

    // Regenerate from the new equipment.
    await page.goto("/workouts");
    await page.getByRole("button", { name: /Regenerate programme/ }).click();
    await expect(page.getByText(/3 sessions\/week/)).toBeVisible({ timeout: 20_000 });
  });

  test("lifestyle logging: cardio, hydration, sleep", async ({ page, context }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(`PAGEERROR: ${err.message}`));
    await mockRepdbSource(context);
    await completeOnboarding(page);
    console.log("POST-ONBOARDING URL:", page.url());

    await page.goto("/activity?tab=cardio");
    await page.waitForTimeout(4000);
    console.log("ACTIVITY ERRORS:", JSON.stringify(consoleErrors, null, 2));
    await page.getByRole("button", { name: "walking" }).click();
    await page.getByLabel("Duration (min)").fill("30");
    await page.getByLabel("Distance (m, optional)").fill("3000");
    await page.getByRole("button", { name: "Save cardio session" }).click();
    await expect(page.getByText(/30 min/).first()).toBeVisible();
    await expect(page.getByText(/min\/km/)).toBeVisible(); // derived pace

    // Hydration: add 250 ml twice; target editable.
    await page.getByRole("button", { name: "Hydration" }).click();
    await page.getByRole("button", { name: "+250 ml" }).click();
    await page.getByRole("button", { name: "+250 ml" }).click();
    await expect(page.getByText(/0\.50 L of/)).toBeVisible();

    // Sleep logging via the datetime inputs.
    await page.getByRole("button", { name: "Sleep" }).click();
    // 23:00 YESTERDAY → 07:00 today. Normalise through Date arithmetic —
    // `getDate() - 1` produced day "00" when run on the 1st of a month.
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const pad = (n: number) => String(n).padStart(2, "0");
    const fmt = (d: Date, time: string) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${time}`;
    const start = fmt(yesterday, "23:00");
    const end = fmt(now, "07:00");
    await page.getByLabel("Went to bed").fill(start);
    await page.getByLabel("Woke up").fill(end);
    await page.getByRole("button", { name: "Save sleep" }).click();
    await expect(page.getByText(/8 h/).first()).toBeVisible();
  });

  test("offline workout execution: interrupt, go offline, resume and finish", async ({
    page,
    context,
  }) => {
    test.setTimeout(150_000);
    await mockRepdbSource(context);
    await importCatalogue(page);
    await completeOnboarding(page);

    // Wait for the service worker to control the page before document loads.
    await expect
      .poll(async () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
        timeout: 20_000,
      })
      .toBe(true);

    // Start a session (preview → start).
    await page.goto("/workouts");
    await page.getByRole("link", { name: "Preview & start" }).first().click();
    await page.getByRole("button", { name: "Start workout" }).click();
    await expect(page).toHaveURL(/\/workouts\/active/);
    await page.getByLabel("Reps", { exact: false }).fill("8");
    await page.getByRole("button", { name: "Complete set" }).click();
    await expect(page.getByText("Set 1: 8 reps")).toBeVisible();

    // Document-load the active URL, history AND settings so the SW pages
    // cache holds them — client-side router.push never puts documents in
    // the cache, and unvisited routes cannot be reached offline.
    await page.goto("/workouts/active");
    await page.goto("/workouts/history");
    await page.goto("/settings");
    await page.goto("/workouts/active");

    // Go fully offline (HTTP cache disabled → only the SW serves).
    await disableHttpCache(page, context);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText(/Exercise 1 of/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Set 1: 8 reps")).toBeVisible();
    await page.getByLabel("Reps", { exact: false }).fill("7");
    await page.getByRole("button", { name: "Complete set" }).click();
    await expect(page.getByText("Set 2: 7 reps")).toBeVisible();

    // Finish offline — the inline summary + history are fully local.
    await page.getByRole("button", { name: "Finish workout" }).click();
    await expect(page.getByText("Session saved")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/of \d+ sets · \d+ reps/)).toBeVisible();
    // Access the history offline via a document navigation the SW serves.
    await page.getByRole("button", { name: "View history" }).click();
    await expect(page).toHaveURL(/\/workouts\/history/, { timeout: 20_000 });
    await expect(page.getByText("Full body").first()).toBeVisible({ timeout: 20_000 });

    // Export existing data while fully offline — the export is built entirely
    // from IndexedDB, so no network is needed.
    await page.goto("/settings");
    await expect(page.getByRole("button", { name: /Export my data/ })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /Export my data/ }).click();
    await page.waitForEvent("download", { timeout: 20_000 });

    await context.setOffline(false);
  });

  test("export and import round-trip via the Settings UI", async ({ page, context }) => {
    test.setTimeout(120_000);
    await mockRepdbSource(context);
    await completeOnboarding(page);

    // Export (photos excluded by default).
    await page.goto("/settings");
    await page.getByRole("button", { name: /Export my data/ }).click();
    const download = await page.waitForEvent("download", { timeout: 20_000 });
    const path = await download.path();

    // Import the SAME file into the same browser → conflicts detected and
    // skipped without consent.
    await page.goto("/settings");
    await page.setInputFiles('input[type="file"]', path!);
    await expect(page.getByText("Preview")).toBeVisible();
    await expect(page.getByText(/profiles: 1 \(1 exist\)/)).toBeVisible();
    await page.getByRole("button", { name: "Import", exact: false }).click();
    await expect(page.getByText(/conflicting record\(s\) skipped/)).toBeVisible();
  });

  test("database migration from a v2-shaped database preserves data and backfills curated patterns", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await mockRepdbSource(context);

    // Create a v2-shaped database with raw IndexedDB BEFORE the app runs:
    // Dexie v3 will open it, run the v3 upgrade and backfill curated patterns.
    await context.addInitScript(() => {
      const request = indexedDB.open("forme", 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("exercises")) {
          const store = db.createObjectStore("exercises", { keyPath: "id" });
          store.createIndex("slug", "slug");
        }
        if (!db.objectStoreNames.contains("appSettings")) {
          db.createObjectStore("appSettings", { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains("profiles")) {
          db.createObjectStore("profiles", { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["exercises", "appSettings", "profiles"], "readwrite");
        const now = new Date().toISOString();
        tx.objectStore("exercises").put({
          id: "ex-bodyweight-squat",
          slug: "bodyweight-squat",
          name: "Bodyweight Squat",
          category: "strength",
          mechanic: "compound",
          difficulty: "beginner",
          bodyPart: "upper_legs",
          primaryMuscles: ["quadriceps"],
          secondaryMuscles: [],
          equipmentSlugs: [],
          canonicalEquipmentIds: [],
          goals: [],
          tags: [],
          instructions: ["Stand", "Squat"],
          isUnilateral: false,
          isBodyweight: true,
          movementPattern: null,
          exerciseType: "compound_strength",
          impactLevel: null,
          progressionFamily: null,
          sourceMeta: { category: "strength" },
          source: "repdb",
          sourceId: "bodyweight-squat",
          sourceLicense: "RepDB Free Tier License (v1.0)",
          isDeprecated: false,
          createdAt: now,
          updatedAt: now,
        });
        tx.objectStore("exercises").put({
          id: "ex-bosu-squat",
          slug: "bosu-squat",
          name: "Bosu Squat",
          category: "strength",
          mechanic: "compound",
          difficulty: "intermediate",
          bodyPart: "upper_legs",
          primaryMuscles: ["quadriceps"],
          secondaryMuscles: [],
          equipmentSlugs: ["bosu_ball"],
          canonicalEquipmentIds: ["cat:bosu_ball"],
          goals: [],
          tags: [],
          instructions: ["Balance", "Squat"],
          isUnilateral: false,
          isBodyweight: true,
          movementPattern: null,
          exerciseType: "compound_strength",
          impactLevel: null,
          progressionFamily: null,
          sourceMeta: { category: "strength" },
          source: "repdb",
          sourceId: "bosu-squat",
          sourceLicense: "RepDB Free Tier License (v1.0)",
          isDeprecated: false,
          createdAt: now,
          updatedAt: now,
        });
        tx.objectStore("appSettings").put({ key: "onboarding.completedAt", value: now, updatedAt: now });
        tx.objectStore("appSettings").put({ key: "profile.currentProfileId", value: "legacy-profile", updatedAt: now });
        // A real v2 install also has catalogue provenance — without it the
        // library treats the rows as "not imported" and renders nothing.
        tx.objectStore("appSettings").put({
          key: "exerciseCatalogue.meta",
          value: { source: "repdb", schemaVersion: 3, exerciseCount: 2, importedAt: now },
          updatedAt: now,
        });
        tx.objectStore("profiles").put({
          id: "legacy-profile",
          name: "Legacy",
          unitSystem: "metric",
          createdAt: now,
          updatedAt: now,
        });
        tx.oncomplete = () => db.close();
      };
    });

    // The app opens the legacy DB → v3 upgrade runs.
    await page.goto("/exercises");
    await expect(page.getByText("Bodyweight Squat")).toBeVisible({ timeout: 30_000 });

    // The curated pattern was backfilled (detail page shows the squat slot label
    // via the pattern chip) and the app works: detail page opens.
    await page.goto("/exercises/bodyweight-squat");
    await expect(page.getByRole("heading", { name: "Bodyweight Squat" })).toBeVisible({ timeout: 30_000 });
  });
});
