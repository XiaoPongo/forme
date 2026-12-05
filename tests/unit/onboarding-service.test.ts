import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SETTINGS_KEYS } from "@/core/types/settings";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { DataError } from "@/lib/db/errors";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";
import { ensureOnboardedProfile } from "@/modules/profile/onboarding-service";

let counter = 0;

const INPUT = { name: "Test User", unitSystem: "metric" as const };

describe("ensureOnboardedProfile (onboarding reliability)", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;

  beforeEach(() => {
    db = createFormeDatabase(`forme-onboarding-${++counter}`);
    repos = createFormeRepositories(db);
  });

  afterEach(() => {
    db.close();
  });

  it("creates the profile and completion flag in ONE transaction", async () => {
    const outcome = await ensureOnboardedProfile(repos, INPUT);
    expect(outcome.created).toBe(true);
    expect(outcome.recovered).toBe(false);
    expect(await repos.profiles.getCurrentId()).toBe(outcome.profile.id);
    expect(await repos.settings.getOnboardingCompletedAt()).not.toBeNull();
    expect(await db.profiles.count()).toBe(1);
  });

  it("retrying after a completed onboarding does NOT duplicate or overwrite the profile", async () => {
    const first = await ensureOnboardedProfile(repos, INPUT);
    const createdAt = first.profile.createdAt;

    // A retry with a DIFFERENT name must not overwrite the existing profile.
    const second = await ensureOnboardedProfile(repos, { name: "Different Name", unitSystem: "imperial" });
    expect(second.created).toBe(false);
    expect(second.profile.id).toBe(first.profile.id);
    expect(second.profile.name).toBe("Test User"); // original data untouched
    expect(second.profile.unitSystem).toBe("metric");
    expect(second.profile.createdAt).toBe(createdAt);
    expect(await db.profiles.count()).toBe(1);
  });

  it("RECOVERS a profile whose completion flag never landed (interrupted onboarding)", async () => {
    // Simulate the crash: profile row exists, completion flag missing.
    const profile = await repos.profiles.create(INPUT);
    await db.appSettings.delete(SETTINGS_KEYS.onboardingCompletedAt);
    expect(await repos.settings.getOnboardingCompletedAt()).toBeNull();

    const outcome = await ensureOnboardedProfile(repos, INPUT);
    expect(outcome.created).toBe(false);
    expect(outcome.recovered).toBe(true);
    expect(outcome.profile.id).toBe(profile.id);
    expect(await repos.settings.getOnboardingCompletedAt()).not.toBeNull();
    expect(await db.profiles.count()).toBe(1); // no duplicate
    const stored = await repos.profiles.get(profile.id);
    expect(stored.name).toBe("Test User"); // data not overwritten
  });

  it("ignores the submitted input when a profile already exists (input is only for creation)", async () => {
    const profile = await repos.profiles.create(INPUT);
    await db.appSettings.delete(SETTINGS_KEYS.onboardingCompletedAt);

    // A retry posts whatever the (reloaded) form held; with a current profile
    // present the service adopts it and never validates/overwrites from input.
    const outcome = await ensureOnboardedProfile(repos, { name: "", unitSystem: "imperial" });
    expect(outcome.recovered).toBe(true);
    expect(outcome.profile.id).toBe(profile.id);
    expect(outcome.profile.name).toBe("Test User");
    expect(outcome.profile.unitSystem).toBe("metric");
    expect(await repos.settings.getOnboardingCompletedAt()).not.toBeNull();
    expect(await db.profiles.count()).toBe(1);
  });

  it("validates input ONLY on the creation path (no profile yet)", async () => {
    const error = await ensureOnboardedProfile(repos, { name: "", unitSystem: "metric" }).catch((e) => e);
    // The typed code must survive the Dexie transaction boundary.
    expect(error).toBeInstanceOf(DataError);
    expect((error as DataError).code).toBe("VALIDATION_FAILED");
    expect(await db.profiles.count()).toBe(0);
  });

  it("simultaneous onboarding attempts create exactly ONE profile (check inside the tx)", async () => {
    const [a, b] = await Promise.all([
      ensureOnboardedProfile(repos, INPUT),
      ensureOnboardedProfile(repos, { name: "Race User", unitSystem: "imperial" }),
    ]);
    expect(await db.profiles.count()).toBe(1);
    expect(a.profile.id).toBe(b.profile.id);
    expect(a.created !== b.created).toBe(true); // exactly one creator
    expect(await repos.profiles.getCurrentId()).toBe(a.profile.id);
    expect(await repos.settings.getOnboardingCompletedAt()).not.toBeNull();
    // The loser adopted the winner — the competing form input never overwrote it.
    const stored = await repos.profiles.get(a.profile.id);
    expect(stored.name).toBe("Test User");
    expect(stored.unitSystem).toBe("metric");
  });

});
