/**
 * IndexedDB constants. Table names are mirrored 1:1 by the Dexie schema in
 * `src/lib/db/dexie.ts` and documented in DATA_MODEL.md.
 */

export const DB_NAME = "forme" as const;
/** Frozen: v1 Phase 1; v2 taxonomy indexes; v3 personalisation + cardio + curated patterns; v4 wellbeing compound indexes. */
export const DB_SCHEMA_VERSION = 4 as const;

/** The 23 tables of schema v1 + the 2 added by v3 (trainingProfiles, cardioSessions). */
export const DB_TABLE_NAMES = [
  "profiles",
  "goals",
  "equipment",
  "exercises",
  "exerciseMedia",
  "exerciseRelations",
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
] as const;

export type DbTableName = (typeof DB_TABLE_NAMES)[number];
