import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FormeDatabase } from "@/lib/db/dexie";

/**
 * Verifies the REAL v1 → v2 Dexie migration (Phase 1.1): a database created
 * with the frozen version-1 schema is reopened by FormeDatabase (v1+v2) and
 * the upgrade backfills the FORME taxonomy fields deterministically, without
 * touching user data or catalogue equipment rows.
 */

/** FROZEN version-1 stores spec — copied verbatim from lib/db/dexie.ts v1 block. */
const V1_STORES = {
  profiles: "id, createdAt",
  goals: "id, profileId, status, startDate",
  equipment: "id, slug, category, scope, [scope+profileId]",
  exercises: "id, slug, name, category, source, bodyPart, &[source+sourceId], isDeprecated",
  exerciseMedia: "id, exerciseId",
  exerciseRelations: "id, exerciseId, relatedExerciseId",
  workoutPlans: "id, profileId, status, createdAt",
  workoutDays: "id, planId, &[planId+dayIndex]",
  workoutSessions: "id, profileId, status, startedAt, localDate",
  workoutExercises: "id, sessionId, exerciseId, [sessionId+orderIndex]",
  workoutSets: "id, sessionExerciseId, completedAt",
  exerciseProgress: "id, profileId, exerciseId, [profileId+exerciseId]",
  weightEntries: "id, profileId, localDate, &[profileId+localDate]",
  bodyMeasurements: "id, profileId, localDate, site, [profileId+site]",
  bodyFatEntries: "id, profileId, localDate",
  progressPhotos: "id, profileId, localDate",
  recoveryEntries: "id, profileId, localDate",
  sleepEntries: "id, profileId, localDate",
  hydrationEntries: "id, profileId, localDate, loggedAt",
  personalRecords: "id, profileId, exerciseId, [profileId+exerciseId], achievedAt",
  coachInsights: "id, profileId, kind, generatedAt",
  notifications: "id, profileId, kind, createdAt",
  appSettings: "key",
} as const;

const T = "2026-01-01T00:00:00.000Z";

let counter = 0;
let dbName: string;

beforeEach(() => {
  dbName = `forme-migration-${++counter}`;
});

afterEach(() => {
  // Connections are closed inside each test; fake-indexeddb keeps per-name DBs.
});

async function createV1Database(): Promise<Dexie> {
  const db = new Dexie(dbName);
  db.version(1).stores(V1_STORES);
  await db.open();
  await db.table("exercises").bulkAdd([
    {
      id: "ex-strength",
      name: "Old Row",
      slug: "old-row",
      category: "strength",
      mechanic: "compound",
      bodyPart: "waist",
      equipmentSlugs: ["ab_wheel"],
      primaryMuscles: [],
      secondaryMuscles: [],
      goals: [],
      tags: [],
      instructions: [],
      source: "repdb",
      sourceId: "old-row",
      sourceLicense: null,
      isDeprecated: false,
      createdAt: T,
      updatedAt: T,
    },
    {
      id: "ex-cardio",
      name: "Old Run",
      slug: "old-run",
      category: "cardio",
      mechanic: null,
      bodyPart: null,
      equipmentSlugs: [],
      primaryMuscles: [],
      secondaryMuscles: [],
      goals: [],
      tags: [],
      instructions: [],
      source: "repdb",
      sourceId: "old-run",
      sourceLicense: null,
      isDeprecated: false,
      createdAt: T,
      updatedAt: T,
    },
  ]);
  // A user-owned equipment row that must survive untouched.
  await db.table("equipment").bulkAdd([
    {
      id: "user-equip-1",
      name: "Home Bench",
      slug: "bench",
      category: "other",
      scope: "user",
      profileId: "profile-1",
      createdAt: T,
      updatedAt: T,
    },
  ]);
  return db;
}

describe("Dexie v1 → v2 migration", () => {
  it("backfills FORME taxonomy fields deterministically, non-destructively", async () => {
    const v1 = await createV1Database();
    v1.close();

    const db = new FormeDatabase(dbName); // declares v1 + v2 → upgrade runs
    await db.open();

    const strength = await db.exercises.get("ex-strength");
    expect(strength).toBeTruthy();
    expect(strength!.name).toBe("Old Row"); // data preserved
    expect(strength!.exerciseType).toBe("compound_strength"); // derived rule
    expect(strength!.movementPattern).toBeNull(); // strength: no invented pattern
    expect(strength!.canonicalEquipmentIds).toEqual(["cat:ab_wheel"]);
    expect(strength!.isUnilateral).toBeNull();
    expect(strength!.isBodyweight).toBeNull();
    expect(strength!.impactLevel).toBeNull();
    expect(strength!.progressionFamily).toBeNull();
    expect(strength!.sourceMeta).toEqual({
      category: "strength",
      mechanic: "compound",
      body_part: "waist",
    });

    const cardio = await db.exercises.get("ex-cardio");
    expect(cardio!.movementPattern).toBe("cardio"); // 1:1 category rule
    expect(cardio!.exerciseType).toBe("cardio");
    expect(cardio!.canonicalEquipmentIds).toEqual([]);

    // Equipment rows: only the unique index is added; data untouched.
    const equip = await db.equipment.get("user-equip-1");
    expect(equip).toBeTruthy();
    expect(equip!.name).toBe("Home Bench");

    db.close();
  });

  it("fails LOUDLY when the unique [scope+slug] equipment identity would be violated", async () => {
    const v1 = await createV1Database();
    await v1.table("equipment").bulkAdd([
      { id: "cat-a", name: "Bench A", slug: "bench", category: "other", scope: "catalogue", profileId: null, createdAt: T, updatedAt: T },
      { id: "cat-b", name: "Bench B", slug: "bench", category: "other", scope: "catalogue", profileId: null, createdAt: T, updatedAt: T },
    ]);
    v1.close();

    const db = new FormeDatabase(dbName);
    await expect(db.open()).rejects.toThrow(); // duplicate catalogue identity
  });
});
