import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REPODB_MEDIA_ATTRIBUTION } from "@/core/constants/repdb";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";
import type { ExerciseCatalogueInput } from "@/core/types/exercise";
import { SETTINGS_KEYS } from "@/core/types/settings";

let counter = 0;

function entry(overrides: Partial<ExerciseCatalogueInput> = {}): ExerciseCatalogueInput {
  return {
    name: "Ab Wheel Rollout",
    slug: "ab-wheel-rollout",
    description: "A core exercise rolling a wheel forward and back.",
    category: "strength",
    forceType: "pull",
    mechanic: "compound",
    difficulty: "intermediate",
    bodyPart: "core",
    primaryMuscles: ["rectus_abdominis"],
    secondaryMuscles: ["obliques"],
    equipmentSlugs: ["ab_wheel"],
    goals: ["hypertrophy"],
    tags: ["core"],
    instructions: ["Kneel and hold the wheel."],
    isUnilateral: false,
    isBodyweight: false,
    movementPattern: null,
    exerciseType: "compound_strength",
    impactLevel: null,
    progressionFamily: null,
    sourceMeta: { category: "strength", mechanic: "compound" },
    source: "repdb",
    sourceId: "ab-wheel-rollout",
    sourceLicense: "RepDB Free Tier License (v1.0)",
    media: [
      {
        kind: "image",
        variant: "start",
        remoteUrl: "https://example.com/images/flat/ab-wheel-rollout-start.webp",
        mimeType: "image/webp",
        attribution: REPODB_MEDIA_ATTRIBUTION,
      },
    ],
    ...overrides,
  };
}

describe("ExerciseRepository.importCatalogue", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;

  beforeEach(() => {
    db = createFormeDatabase(`forme-exercises-${++counter}`);
    repos = createFormeRepositories(db);
  });

  afterEach(() => {
    db.close();
  });

  it("imports entries and replaces media rows", async () => {
    const summary = await repos.exercises.importCatalogue([entry()]);
    expect(summary.created).toBe(1);
    expect(summary.mediaRows).toBe(1);
    const stored = await repos.exercises.findBySource("ab-wheel-rollout");
    expect(stored?.name).toBe("Ab Wheel Rollout");
    expect(stored?.sourceLicense).toContain("RepDB");
    const media = await repos.exercises.listMedia(stored!.id);
    expect(media).toHaveLength(1);
    expect(media[0]?.attribution).toBe(REPODB_MEDIA_ATTRIBUTION);
  });

  it("re-import UPDATES in place with a stable id (no deletion of history)", async () => {
    const first = await repos.exercises.importCatalogue([entry()]);
    const original = await repos.exercises.findBySource("ab-wheel-rollout");

    const second = await repos.exercises.importCatalogue([
      entry({ name: "Ab Wheel Rollout (renamed)" }),
    ]);
    expect(second.created).toBe(0);
    expect(second.updated).toBe(1);
    expect(first.created).toBe(1);

    const renamed = await repos.exercises.findBySource("ab-wheel-rollout");
    expect(renamed?.id).toBe(original?.id); // stable id — history survives
    expect(renamed?.name).toBe("Ab Wheel Rollout (renamed)");
    expect(renamed?.createdAt).toBe(original?.createdAt);
  });

  it("flags entries missing from the source as deprecated instead of deleting them", async () => {
    await repos.exercises.importCatalogue([entry()]);
    // Refresh with a DIFFERENT exercise — the old one must survive, deprecated.
    const summary = await repos.exercises.importCatalogue([
      entry({ slug: "push-press", sourceId: "push-press", name: "Push Press" }),
    ]);
    expect(summary.deprecated).toBe(1);
    const old = await repos.exercises.findBySource("ab-wheel-rollout");
    expect(old).not.toBeNull();
    expect(old?.isDeprecated).toBe(true);
    // It is excluded from the default list but kept in storage.
    const visible = await repos.exercises.list();
    expect(visible.map((e) => e.sourceId)).not.toContain("ab-wheel-rollout");
    expect((await repos.exercises.count()) === 2).toBe(true);
  });

  it("rejects invalid entries and imports nothing (atomic batch)", async () => {
    await expect(
      repos.exercises.importCatalogue([entry(), entry({ slug: "Bad Slug!", sourceId: "bad" })]),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await repos.exercises.count()).toBe(0);
  });

  it("does not touch user tables during import", async () => {
    const profile = await repos.profiles.create({ name: "User", unitSystem: "metric" });
    await repos.workouts.createSession({
      profileId: profile.id,
      name: "Historic session",
      localDate: "2026-11-25",
      utcOffsetMinutes: 0,
      exercises: [{ exerciseId: "any-exercise", orderIndex: 0 }],
    });

    await repos.exercises.importCatalogue([entry()]);

    const sessions = await db.workoutSessions.toArray();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.name).toBe("Historic session");
    const exerciseRows = await db.workoutExercises.toArray();
    expect(exerciseRows[0]?.exerciseId).toBe("any-exercise");
  });
});

describe("catalogue import — Phase 1.1 invariants", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;

  beforeEach(() => {
    db = createFormeDatabase(`forme-catalogue-${++counter}`);
    repos = createFormeRepositories(db);
  });

  afterEach(() => {
    db.close();
  });

  it("PRESERVES cached image references across a repeated import", async () => {
    await repos.exercises.importCatalogue([entry()]);
    const stored = await repos.exercises.findBySource("ab-wheel-rollout");
    const mediaBefore = await repos.exercises.listMedia(stored!.id);
    // Simulate the offline image cache marking the row.
    await db.exerciseMedia.put({ ...mediaBefore[0]!, localCacheKey: "cache/ab-wheel-start" });

    const summary = await repos.exercises.importCatalogue([entry()]);
    expect(summary.mediaPreserved).toBe(1);
    expect(summary.mediaRemoved).toBe(0);

    const mediaAfter = await repos.exercises.listMedia(stored!.id);
    expect(mediaAfter).toHaveLength(1);
    expect(mediaAfter[0]!.id).toBe(mediaBefore[0]!.id); // same row identity
    expect(mediaAfter[0]!.localCacheKey).toBe("cache/ab-wheel-start"); // cache reference survived
    expect(mediaAfter[0]!.attribution).toContain("RepDB"); // attribution preserved
  });

  it("updates a row when source metadata changes but keeps its identity", async () => {
    await repos.exercises.importCatalogue([entry()]);
    const stored = await repos.exercises.findBySource("ab-wheel-rollout");
    const before = (await repos.exercises.listMedia(stored!.id))[0]!;
    await db.exerciseMedia.put({ ...before, localCacheKey: "cache/x" });

    await repos.exercises.importCatalogue([
      entry({
        media: [
          {
            kind: "image",
            variant: "start",
            remoteUrl: before.remoteUrl, // same asset…
            mimeType: "image/webp-v2", // …new metadata
            attribution: "Exercise image data by RepDB (repdb.co), RepDB Free Tier License",
          },
        ],
      }),
    ]);
    const after = (await repos.exercises.listMedia(stored!.id))[0]!;
    expect(after.id).toBe(before.id);
    expect(after.mimeType).toBe("image/webp-v2");
    expect(after.localCacheKey).toBe("cache/x");
  });

  it("removes obsolete references ONLY when the source no longer supplies the asset", async () => {
    await repos.exercises.importCatalogue([entry()]);
    const stored = await repos.exercises.findBySource("ab-wheel-rollout");

    // Refresh WITHOUT the media entry — the reference is dropped from the DB…
    const summary = await repos.exercises.importCatalogue([entry({ media: [] })]);
    expect(summary.mediaRemoved).toBe(1);
    expect(await repos.exercises.listMedia(stored!.id)).toHaveLength(0);

    // …but a DIFFERENT exercise's media is untouched.
    await repos.exercises.importCatalogue([
      entry({ slug: "push-press", sourceId: "push-press", name: "Push Press" }),
      entry(),
    ]);
    const pushPress = await repos.exercises.findBySource("push-press");
    expect(await repos.exercises.listMedia(pushPress!.id)).toHaveLength(1);
  });

  it("creates canonical catalogue equipment rows with stable ids", async () => {
    const summary = await repos.exercises.importCatalogue([entry()]);
    expect(summary.equipmentCreated).toBe(1);
    const equipment = await repos.exercises.listCatalogueEquipment();
    expect(equipment).toHaveLength(1);
    expect(equipment[0]!.id).toBe("cat:ab_wheel");
    expect(equipment[0]!.scope).toBe("catalogue");
    expect(equipment[0]!.profileId).toBeNull();

    // Re-import: upsert, not duplicate.
    const again = await repos.exercises.importCatalogue([entry()]);
    expect(again.equipmentCreated).toBe(0);
    expect(await repos.exercises.listCatalogueEquipment()).toHaveLength(1);
  });

  it("writes provenance metadata in the SAME transaction (atomic import)", async () => {
    const summary = await repos.exercises.importCatalogue([entry()], {
      catalogueMeta: {
        source: "repdb",
        schemaVersion: 3,
        exerciseCount: 1,
        importedAt: "2026-11-25T10:00:00.000Z",
      },
    });
    expect(summary.provenanceWritten).toBe(true);
    const meta = await repos.settings.getExerciseCatalogueMeta();
    expect(meta?.exerciseCount).toBe(1);
  });

  it("rolls back the ENTIRE import when the metadata is invalid (no partial state)", async () => {
    await expect(
      repos.exercises.importCatalogue([entry()], {
        catalogueMeta: {
          source: "repdb",
          schemaVersion: -1, // invalid → repo rejects inside the import flow
          exerciseCount: 1,
          importedAt: "2026-11-25T10:00:00.000Z",
        },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    expect(await db.exercises.count()).toBe(0);
    expect(await db.exerciseMedia.count()).toBe(0);
    expect(await db.equipment.count()).toBe(0);
    expect(await db.appSettings.get(SETTINGS_KEYS.exerciseCatalogueMeta)).toBeUndefined();
  });

  it("never touches user tables during import (with taxonomy fields now present)", async () => {
    const profile = await repos.profiles.create({ name: "User", unitSystem: "metric" });
    await repos.workouts.createSession({
      profileId: profile.id,
      name: "Historic session",
      localDate: "2026-11-25",
      utcOffsetMinutes: 0,
      exercises: [{ exerciseId: "any-exercise", orderIndex: 0 }],
    });

    await repos.exercises.importCatalogue([entry()], {
      catalogueMeta: { source: "repdb", schemaVersion: 3, exerciseCount: 1, importedAt: "2026-11-25T10:00:00.000Z" },
    });

    const sessions = await db.workoutSessions.toArray();
    expect(sessions).toHaveLength(1);
    const stored = await repos.exercises.findBySource("ab-wheel-rollout");
    expect(stored?.canonicalEquipmentIds).toEqual(["cat:ab_wheel"]);
    expect(stored?.movementPattern).toBeNull();
    expect(stored?.exerciseType).toBe("compound_strength");
  });

  it("reports the EXACT number of deleted media records", async () => {
    const attribution = "Exercise image data by RepDB (repdb.co), RepDB Free Tier License";
    const twoMedia = entry({
      media: [
        { kind: "image", variant: "start", remoteUrl: "https://cdn.example.com/ab-wheel-start.webp", mimeType: "image/webp", attribution },
        { kind: "image", variant: "peak", remoteUrl: "https://cdn.example.com/ab-wheel-peak.webp", mimeType: "image/webp", attribution },
      ],
    });
    await repos.exercises.importCatalogue([twoMedia]);

    // Both references obsolete → counter reflects BOTH deleted records.
    const allRemoved = await repos.exercises.importCatalogue([entry({ media: [] })]);
    expect(allRemoved.mediaRemoved).toBe(2);

    // Restore both, then drop one → partial removal reports the partial count.
    await repos.exercises.importCatalogue([twoMedia]);
    const partial = await repos.exercises.importCatalogue([
      entry({ media: [twoMedia.media[0]!] }),
    ]);
    expect(partial.mediaRemoved).toBe(1);
  });


  it("findBySlug resolves slugs (Phase 2 detail view)", async () => {
    await repos.exercises.importCatalogue([entry()]);
    const found = await repos.exercises.findBySlug("ab-wheel-rollout");
    expect(found?.name).toBe("Ab Wheel Rollout");
    expect(await repos.exercises.findBySlug("unknown-slug")).toBeNull();
  });

  it("counts media rows and deprecated entries (Phase 2 status)", async () => {
    await repos.exercises.importCatalogue([entry(), entry({ slug: "burpee", sourceId: "burpee", name: "Burpee", category: "cardio", exerciseType: "cardio", movementPattern: "cardio", equipmentSlugs: [] })]);
    expect(await repos.exercises.countMedia()).toBe(2);
    expect(await repos.exercises.countDeprecated()).toBe(0);
    // A refresh without "burpee" flags it deprecated — never deleted.
    await repos.exercises.importCatalogue([entry()]);
    expect(await repos.exercises.countDeprecated()).toBe(1);
  });

  it("setMediaCacheKey records (and clears) the offline cache reference", async () => {
    await repos.exercises.importCatalogue([entry()]);
    const media = await repos.exercises.listMedia((await repos.exercises.findBySlug("ab-wheel-rollout"))!.id);
    const row = media[0]!;
    expect(row.localCacheKey).toBeNull();
    await repos.exercises.setMediaCacheKey(row.id, row.remoteUrl);
    expect((await repos.exercises.listMedia(row.exerciseId))[0]!.localCacheKey).toBe(row.remoteUrl);
    await repos.exercises.setMediaCacheKey(row.id, null);
    expect((await repos.exercises.listMedia(row.exerciseId))[0]!.localCacheKey).toBeNull();
    await expect(repos.exercises.setMediaCacheKey("missing-id", "x")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

});
