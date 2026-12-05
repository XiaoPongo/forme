import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";
import { exportUserData, previewImport, applyImport } from "@/lib/transfer/export-import";
import { createBaseRecord, nowIso } from "@/core/domain/record";
import { currentLocalDay } from "@/core/domain/day";
import { SETTINGS_KEYS } from "@/core/types/settings";

/**
 * Phase 3 export/import: photos excluded by default (opt-in), conflicts
 * detected and only overwritten with explicit consent, invalid rows skipped.
 * The catalogue is NEVER part of a transfer.
 */

let counter = 0;

async function seedProfileWithWorkout(repos: FormeRepositories): Promise<void> {
  const repos2 = repos as FormeRepositories;
  await repos2.profiles.ensureOnboardedProfile(
    { name: "Alex", unitSystem: "metric", timezone: "Europe/Berlin" },
    nowIso(),
  );
  const profileId = (await repos2.settings.getCurrentProfileId())!;
  const day = currentLocalDay(new Date());
  await repos2.workouts.createSession({
    profileId,
    name: "Full body A",
    localDate: day.localDate,
    utcOffsetMinutes: day.utcOffsetMinutes,
    exercises: [{ exerciseId: "ex-1", orderIndex: 0, targetSets: 3, targetReps: "8-10", targetRestSeconds: 90, notes: null }],
  });
  await repos2.training.upsert(profileId, {
    primaryGoal: "muscle_gain",
    secondaryGoals: [],
    experience: "intermediate",
    equipmentIds: ["eq:dumbbell"],
    daysPerWeek: 4,
    sessionDurationMinutes: 45,
    preferredDays: [1, 3],
    environment: "home",
    avoidPatterns: [],
    avoidExerciseIds: [],
    limitationNote: null,
    dislikedExerciseIds: [],
    preferredExerciseIds: [],
  });
}

describe("export/import of user data", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;

  beforeEach(async () => {
    db = createFormeDatabase(`forme-transfer-${++counter}`);
    repos = createFormeRepositories(db);
    await seedProfileWithWorkout(repos);
  });

  afterEach(() => {
    db.close();
  });

  it("exports user tables, NEVER the catalogue", async () => {
    const { envelope, counts } = await exportUserData(db, { includePhotos: false });
    expect(envelope.app.name).toBe("FORME");
    expect(counts.workoutSessions).toBe(1);
    expect(counts.trainingProfiles).toBe(1);
    expect(counts.appSettings).toBeGreaterThan(0);
    expect(envelope.data["exercises"]).toBeUndefined();
    expect(envelope.data["exerciseMedia"]).toBeUndefined();
  });

  it("excludes photos by default and includes them only on explicit opt-in", async () => {
    const profileId = (await repos.settings.getCurrentProfileId())!;
    const day = currentLocalDay(new Date());
    const photoBytes = new Uint8Array([1, 2, 3, 250, 251, 252]);
    await repos.wellbeing.addProgressPhoto(
      {
        profileId,
        localDate: day.localDate,
        utcOffsetMinutes: day.utcOffsetMinutes,
        mimeType: "image/png",
        viewAngle: "front",
        note: null,
      },
      new Blob([photoBytes], { type: "image/png" }),
    );

    const excluded = await exportUserData(db, { includePhotos: false });
    expect(excluded.envelope.data["progressPhotos"]).toBeUndefined();

    const included = await exportUserData(db, { includePhotos: true });
    const photos = included.envelope.data["progressPhotos"] as Array<Record<string, unknown>>;
    expect(photos).toHaveLength(1);
    // Must be a REAL base64 string (regression: a floating Promise used to be
    // exported, which JSON.stringify silently rendered as {} — photos lost).
    const base64 = photos[0]!["blobBase64"];
    expect(typeof base64).toBe("string");
    expect(base64).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    expect(atob(base64 as string).length).toBe(photoBytes.length);
    expect(photos[0]!["blob"]).toBeUndefined();
  });

  it("round-trips photos through a second database byte-for-byte", async () => {
    const profileId = (await repos.settings.getCurrentProfileId())!;
    const day = currentLocalDay(new Date());
    const photoBytes = new Uint8Array([9, 8, 7, 6, 5]);
    await repos.wellbeing.addProgressPhoto(
      {
        profileId,
        localDate: day.localDate,
        utcOffsetMinutes: day.utcOffsetMinutes,
        mimeType: "image/png",
        viewAngle: "side",
        note: null,
      },
      new Blob([photoBytes], { type: "image/png" }),
    );

    const exported = await exportUserData(db, { includePhotos: true });
    const json = JSON.stringify(exported.envelope); // exactly what the file contains

    const db2 = createFormeDatabase(`forme-transfer-photos-${counter}`);
    try {
      const preview = await previewImport(json, db2);
      expect(preview.photoCount).toBe(1);
      const result = await applyImport(preview, { overwriteConflicts: false, includePhotos: true }, db2);
      expect(result.photosImported).toBe(1);

      const restored = await db2.progressPhotos.toArray();
      expect(restored).toHaveLength(1);
      const restoredBlob = restored[0]!.blob;
      expect(restoredBlob).toBeInstanceOf(Blob);
      expect(new Uint8Array(await restoredBlob.arrayBuffer())).toEqual(photoBytes);
      // The transient payload must not be persisted as a column.
      expect((restored[0]! as unknown as Record<string, unknown>).blobBase64).toBeUndefined();
    } finally {
      db2.close();
    }
  });

  it("preview detects conflicts; import skips them WITHOUT consent", async () => {
    const first = await exportUserData(db, { includePhotos: false });
    const json = JSON.stringify(first.envelope);
    const preview = await previewImport(json, db);
    expect(preview.counts["workoutSessions"]).toBe(1);
    expect(preview.conflicts["workoutSessions"]).toBe(1); // same id already stored

    const result = await applyImport(preview, { overwriteConflicts: false, includePhotos: false }, db);
    expect(result.imported["workoutSessions"]).toBe(0);
    expect(result.skippedConflicts["workoutSessions"]).toBe(1);
    // The original record is untouched.
    const sessions = await repos.workouts.listSessions((await repos.settings.getCurrentProfileId())!, {});
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.name).toBe("Full body A");
  });

  it("overwrites conflicts ONLY with explicit consent", async () => {
    const first = await exportUserData(db, { includePhotos: false });
    const preview = await previewImport(JSON.stringify(first.envelope), db);
    const result = await applyImport(preview, { overwriteConflicts: true, includePhotos: false }, db);
    expect(result.imported["workoutSessions"]).toBe(1);
    const sessions = await repos.workouts.listSessions((await repos.settings.getCurrentProfileId())!, {});
    expect(sessions).toHaveLength(1); // overwritten, not duplicated
  });

  it("imports into a SECOND device (new DB) and preserves relationships", async () => {
    const db2 = createFormeDatabase(`forme-transfer-target-${counter}`);
    try {
      const exported = await exportUserData(db, { includePhotos: false });
      const preview = await previewImport(JSON.stringify(exported.envelope), db2);
      const result = await applyImport(preview, { overwriteConflicts: false, includePhotos: false }, db2);

      expect(result.imported["profiles"]).toBe(1);
      expect(result.imported["workoutSessions"]).toBe(1);
      expect(result.imported["trainingProfiles"]).toBe(1);

      // The profile pointer (appSettings) came along → the current profile resolves.
      const repos2 = createFormeRepositories(db2);
      const profileId = await repos2.settings.getCurrentProfileId();
      expect(profileId).toBeTruthy();
      const sessions = await repos2.workouts.listSessions(profileId!, {});
      expect(sessions).toHaveLength(1);
      expect(sessions[0]!.profileId).toBe(profileId);
    } finally {
      db2.close();
    }
  });

  it("skips invalid rows instead of failing the whole import", async () => {
    const exported = await exportUserData(db, { includePhotos: false });
    const tampered = {
      ...exported.envelope,
      data: {
        ...exported.envelope.data,
        trainingProfiles: [...(exported.envelope.data["trainingProfiles"] ?? []), { broken: true }],
      },
    };
    const db2 = createFormeDatabase(`forme-transfer-invalid-${counter}`);
    try {
      const preview = await previewImport(JSON.stringify(tampered), db2);
      const result = await applyImport(preview, { overwriteConflicts: false, includePhotos: false }, db2);
      expect(result.skippedInvalid).toBe(1);
      expect(result.imported["trainingProfiles"]).toBe(1); // the valid one landed
    } finally {
      db2.close();
    }
  });

  it("rejects files that are not FORME exports", async () => {
    await expect(previewImport(JSON.stringify({ hello: "world" }), db)).rejects.toThrow(/not a FORME export/i);
    await expect(previewImport("not json at all", db)).rejects.toThrow(/not valid JSON/i);
  });
});

describe("active workout state persistence", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;

  beforeEach(() => {
    db = createFormeDatabase(`forme-active-${++counter}`);
    repos = createFormeRepositories(db);
  });

  afterEach(() => {
    db.close();
  });

  it("stores, validates and clears the live execution state", async () => {
    await repos.settings.set(SETTINGS_KEYS.activeWorkoutState, {
      sessionId: "sess-1",
      currentExerciseIndex: 2,
      currentSetIndex: 1,
      restEndsAt: new Date(Date.now() + 60_000).toISOString(),
      restDurationSeconds: 60,
      elapsedBeforePauseMs: 12_345,
      lastResumeAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const state = await repos.settings.get(SETTINGS_KEYS.activeWorkoutState);
    expect(state?.sessionId).toBe("sess-1");
    expect(state?.currentExerciseIndex).toBe(2);

    // Corrupt value is rejected at the boundary.
    await expect(
      repos.settings.set(SETTINGS_KEYS.activeWorkoutState, { nonsense: true } as never),
    ).rejects.toThrow();

    await repos.settings.set(SETTINGS_KEYS.activeWorkoutState, null);
    expect(await repos.settings.get(SETTINGS_KEYS.activeWorkoutState)).toBeNull();
  });
});

void createBaseRecord;
