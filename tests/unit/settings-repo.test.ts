import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SETTINGS_KEYS } from "@/core/types/settings";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";

let counter = 0;

describe("SettingsRepository", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;

  beforeEach(() => {
    db = createFormeDatabase(`forme-settings-${++counter}`);
    repos = createFormeRepositories(db);
  });

  afterEach(() => {
    db.close();
  });

  it("returns null for missing keys", async () => {
    expect(await repos.settings.getCurrentProfileId()).toBeNull();
    expect(await repos.settings.getOnboardingCompletedAt()).toBeNull();
  });

  it("persists and reads back each known key", async () => {
    await repos.settings.setCurrentProfileId("123e4567-e89b-42d3-a456-426614174000");
    await repos.settings.setOnboardingCompletedAt("2026-11-25T10:00:00.000Z");
    await repos.settings.setExerciseCatalogueMeta({
      source: "repdb",
      schemaVersion: 3,
      exerciseCount: 708,
      importedAt: "2026-11-25T10:05:00.000Z",
    });

    expect(await repos.settings.getCurrentProfileId()).toBe("123e4567-e89b-42d3-a456-426614174000");
    expect(await repos.settings.getOnboardingCompletedAt()).toBe("2026-11-25T10:00:00.000Z");
    const meta = await repos.settings.getExerciseCatalogueMeta();
    expect(meta?.exerciseCount).toBe(708);
    expect(meta?.source).toBe("repdb");
  });

  it("rejects invalid values without writing them", async () => {
    await expect(
      repos.settings.set(SETTINGS_KEYS.currentProfileId, "garbage" as never),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await db.appSettings.get(SETTINGS_KEYS.currentProfileId)).toBeUndefined();
  });

  it("rejects corrupt stored values instead of silently repairing them", async () => {
    await db.appSettings.put({
      key: SETTINGS_KEYS.exerciseCatalogueMeta,
      value: { source: 42 },
      updatedAt: new Date().toISOString(),
    });
    await expect(repos.settings.getExerciseCatalogueMeta()).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("updates rows in place with a new updatedAt", async () => {
    await repos.settings.setOnboardingCompletedAt("2026-11-01T00:00:00.000Z");
    const first = await db.appSettings.get(SETTINGS_KEYS.onboardingCompletedAt);
    await repos.settings.setOnboardingCompletedAt(null);
    const second = await db.appSettings.get(SETTINGS_KEYS.onboardingCompletedAt);
    expect(second?.value).toBeNull();
    expect((second?.updatedAt ?? "") >= (first?.updatedAt ?? "")).toBe(true);
  });
});
