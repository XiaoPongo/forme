import Dexie, { type Table } from "dexie";
import {
  DB_NAME,
  type DbTableName,
} from "@/core/constants/db";
import {
  canonicalEquipmentId,
  deriveExerciseType,
  deriveMovementPattern,
} from "@/core/domain/taxonomy";
import { CURATED_MOVEMENT_PATTERNS } from "@/core/domain/curated-movement";
import type { TrainingProfileRecord, CardioSessionRecord } from "@/core/types/training";
import type {
  AppSettingRecord,
  BodyFatEntryRecord,
  BodyMeasurementRecord,
  CoachInsightRecord,
  EquipmentRecord,
  ExerciseCategory,
  ExerciseMechanic,
  ExerciseMediaRecord,
  ExerciseProgressRecord,
  ExerciseRecord,
  ExerciseRelationRecord,
  GoalRecord,
  HydrationEntryRecord,
  NotificationRecord,
  PersonalRecordRecord,
  ProfileRecord,
  ProgressPhotoRecord,
  RecoveryEntryRecord,
  SleepEntryRecord,
  WeightEntryRecord,
  WorkoutDayRecord,
  WorkoutExerciseRecord,
  WorkoutPlanRecord,
  WorkoutSessionRecord,
  WorkoutSetRecord,
} from "@/core/types";

/**
 * FORME IndexedDB database (Dexie).
 *
 * Version 1 — initial schema. To add tables or indexes in a future release,
 * append a NEW `stores()`/`upgrade()` block (see schema.ts and DATA_MODEL.md);
 * never rewrite an existing version. Dexie applies upgrades in order, so
 * historical records keep their data and gain new fields with defaults.
 *
 * Design invariants:
 * - User records carry `profileId` (multi-profile ready).
 * - Catalogue data (`exercises`, `exerciseMedia`, `exerciseRelations`,
 *   catalogue-scoped `equipment`) is separated from user data by `source` /
 *   `scope` and is refreshed via upsert, never delete.
 * - `appSettings` is a validated key/value store.
 */
export class FormeDatabase extends Dexie {
  profiles!: Table<ProfileRecord, string>;
  goals!: Table<GoalRecord, string>;
  equipment!: Table<EquipmentRecord, string>;
  exercises!: Table<ExerciseRecord, string>;
  exerciseMedia!: Table<ExerciseMediaRecord, string>;
  exerciseRelations!: Table<ExerciseRelationRecord, string>;
  workoutPlans!: Table<WorkoutPlanRecord, string>;
  workoutDays!: Table<WorkoutDayRecord, string>;
  workoutSessions!: Table<WorkoutSessionRecord, string>;
  workoutExercises!: Table<WorkoutExerciseRecord, string>;
  workoutSets!: Table<WorkoutSetRecord, string>;
  exerciseProgress!: Table<ExerciseProgressRecord, string>;
  weightEntries!: Table<WeightEntryRecord, string>;
  bodyMeasurements!: Table<BodyMeasurementRecord, string>;
  bodyFatEntries!: Table<BodyFatEntryRecord, string>;
  progressPhotos!: Table<ProgressPhotoRecord, string>;
  recoveryEntries!: Table<RecoveryEntryRecord, string>;
  sleepEntries!: Table<SleepEntryRecord, string>;
  hydrationEntries!: Table<HydrationEntryRecord, string>;
  personalRecords!: Table<PersonalRecordRecord, string>;
  coachInsights!: Table<CoachInsightRecord, string>;
  notifications!: Table<NotificationRecord, string>;
  trainingProfiles!: Table<TrainingProfileRecord, string>;
  cardioSessions!: Table<CardioSessionRecord, string>;
  appSettings!: Table<AppSettingRecord, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    // ---- Version 1 (frozen — shipped with Phase 1) ----
    this.version(1)
      .stores({
        profiles: "id, createdAt",
        goals: "id, profileId, status, startDate",
        // `scope` separates catalogue rows from user rows.
        equipment: "id, slug, category, scope, [scope+profileId]",
        // `&[source+sourceId]` guarantees one FORME record per catalogue entry.
        exercises:
          "id, slug, name, category, source, bodyPart, &[source+sourceId], isDeprecated",
        exerciseMedia: "id, exerciseId",
        exerciseRelations: "id, exerciseId, relatedExerciseId",
        workoutPlans: "id, profileId, status, createdAt",
        workoutDays: "id, planId, &[planId+dayIndex]",
        workoutSessions: "id, profileId, status, startedAt, localDate",
        workoutExercises: "id, sessionId, exerciseId, [sessionId+orderIndex]",
        workoutSets: "id, sessionExerciseId, completedAt",
        exerciseProgress: "id, profileId, exerciseId, [profileId+exerciseId]",
        // One weight entry per profile per local day — re-logging replaces it.
        weightEntries: "id, profileId, localDate, &[profileId+localDate]",
        bodyMeasurements: "id, profileId, localDate, site, [profileId+site]",
        bodyFatEntries: "id, profileId, localDate",
        progressPhotos: "id, profileId, localDate",
        recoveryEntries: "id, profileId, localDate",
        sleepEntries: "id, profileId, localDate",
        hydrationEntries: "id, profileId, localDate, loggedAt",
        personalRecords:
          "id, profileId, exerciseId, [profileId+exerciseId], achievedAt",
        coachInsights: "id, profileId, kind, generatedAt",
        notifications: "id, profileId, kind, createdAt",
        appSettings: "key",
      })
      .upgrade((tx) => {
        // Version 1 is the initial schema; nothing to upgrade from.
        // Future versions append their own .upgrade() blocks below.
        void tx;
      });

    // ---- Version 2 (Phase 1.1): FORME taxonomy on exercises ----
    // Non-destructive: adds indexed FORME-normalisation fields and a unique
    // equipment identity, backfilling existing rows deterministically.
    // (Pre-release decision: the schema had not shipped to real users, so a
    // clean initial adjustment was possible — the v1→v2 upgrade is implemented
    // anyway as the reference pattern for all future migrations and keeps any
    // existing dev installs valid.)
    // LITERAL 2 — the version chain must be 1 → 2 → 3 → 4 with upgrade
    // functions in version order. (This block previously used the shared
    // DB_SCHEMA_VERSION constant, which silently re-registered this whole
    // upgrade at the CURRENT version whenever the constant was bumped —
    // discovered in Phase 3.1 when bumping to 4 made the v2 normalisation
    // overwrite the v3 curated backfill.)
    this.version(2)
      .stores({
        exercises:
          "id, slug, name, category, source, bodyPart, &[source+sourceId], isDeprecated, movementPattern, exerciseType, progressionFamily",
        equipment: "id, slug, category, scope, [scope+profileId], &[scope+slug]",
      })
      .upgrade(async (tx) => {
        const exercises = tx.table("exercises");
        await exercises.toCollection().modify((record: Record<string, unknown>) => {
          const category = (record.category as string | undefined) ?? "other";
          const mechanic = (record.mechanic as ExerciseMechanic | null | undefined) ?? null;
          const equipmentSlugs = (record.equipmentSlugs as string[] | undefined) ?? [];
          record.description = (record.description as string | null | undefined) ?? null;
          record.isUnilateral = (record.isUnilateral as boolean | null | undefined) ?? null;
          record.isBodyweight = (record.isBodyweight as boolean | null | undefined) ?? null;
          record.movementPattern = deriveMovementPattern(category as ExerciseCategory);
          record.exerciseType = deriveExerciseType(category as ExerciseCategory, mechanic);
          record.impactLevel = null;
          record.progressionFamily = null;
          record.canonicalEquipmentIds = equipmentSlugs.map(canonicalEquipmentId);
          // Reconstructed audit metadata from the normalised v1 fields.
          record.sourceMeta = {
            category,
            ...(mechanic ? { mechanic } : {}),
            ...((record.bodyPart as string | undefined)
              ? { body_part: record.bodyPart as string }
              : {}),
          };
        });
        // Equipment rows need no data change; only the unique [scope+slug]
        // index is added. Duplicate catalogue rows cannot exist (imports
        // upserted by slug); a violation would fail the upgrade loudly.
      });

    // ---- Version 3 (Phase 2B/2C/3): training personalisation, cardio,
    //      curated movement-pattern backfill ----
    // - `trainingProfiles`: one personalisation row per profile (unique).
    // - `cardioSessions`: first-class standalone cardio logging.
    // - Existing catalogue exercises get the CURATED movement patterns
    //   backfilled (explicit, reviewed map — unclassified stay null), so an
    //   existing install benefits without re-importing the catalogue.
    this.version(3)
      .stores({
        trainingProfiles: "&profileId",
        cardioSessions: "id, profileId, localDate, startedAt",
      })
      .upgrade(async (tx) => {
        const exercises = tx.table("exercises");
        await exercises.toCollection().modify((record: Record<string, unknown>) => {
          const slug = record.slug as string | undefined;
          if (!slug) return;
          const curated = CURATED_MOVEMENT_PATTERNS[slug];
          if (curated) record.movementPattern = curated;
        });
      });

    // ---- Version 4 (Phase 3.1): missing compound indexes ----
    // The wellbeing repository queries `[profileId+localDate]` on
    // hydrationEntries and recoveryEntries, but v3 never declared those
    // compound indexes — every such query threw SchemaError at runtime,
    // which the UI surfaced as "Storage unavailable". Index-only change:
    // no data transformation is involved.
    this.version(4).stores({
      recoveryEntries: "id, profileId, localDate, [profileId+localDate]",
      hydrationEntries: "id, profileId, localDate, loggedAt, [profileId+localDate]",
    });
  }
}

/** Tables that hold USER data — cleared only by explicit user action. */
export const USER_TABLE_NAMES: readonly DbTableName[] = [
  "profiles",
  "goals",
  "workoutPlans",
  "workoutDays",
  "workoutSessions",
  "workoutExercises",
  "workoutSets",
  "exerciseProgress",
  "weightEntries",
  "bodyMeasurements",
  "bodyFatEntries",
  "progressPhotos",
  "recoveryEntries",
  "sleepEntries",
  "hydrationEntries",
  "personalRecords",
  "coachInsights",
  "notifications",
  "trainingProfiles",
  "cardioSessions",
  "appSettings",
];

/** Tables that hold CATALOGUE data — refreshed via import, never user-owned. */
export const CATALOGUE_TABLE_NAMES: readonly DbTableName[] = [
  "exercises",
  "exerciseMedia",
  "exerciseRelations",
  "equipment",
];

let singleton: FormeDatabase | null = null;

/**
 * Shared database instance for application code (repositories). Tests create
 * their own instances with `createFormeDatabase(uniqueName)` instead, so they
 * never share state with the app database.
 */
export function getDb(): FormeDatabase {
  if (!singleton) {
    singleton = new FormeDatabase();
  }
  return singleton;
}

/** Create a standalone database instance (also the test/CLI entry point). */
export function createFormeDatabase(name?: string): FormeDatabase {
  return new FormeDatabase(name);
}

/** Close the shared instance (used by tests and HMR cleanup). */
export async function closeDb(): Promise<void> {
  if (singleton) {
    singleton.close();
    singleton = null;
  }
}

/** Check the underlying IndexedDB is usable in this browser context. */
export async function checkStorageAvailable(db: FormeDatabase): Promise<boolean> {
  try {
    await db.open();
    return db.isOpen();
  } catch {
    return false;
  }
}
