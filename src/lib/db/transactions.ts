import type { FormeDatabase } from "./dexie";

/**
 * Multi-record operations run inside Dexie transactions so they either fully
 * succeed or leave no partial state behind (IndexedDB transactions are atomic).
 *
 * Dexie's Promise plumbing: the scope function's Promise chain must reach the
 * transaction boundary unmodified — do not swallow or detach promises inside
 * the scope, or the transaction may commit early.
 */

/** Tables involved in workout session operations. */
export const SESSION_TABLES = ["workoutSessions", "workoutExercises"] as const;

/**
 * Tables involved in catalogue import operations — exercises, media,
 * relations, catalogue equipment rows AND the appSettings provenance row are
 * written in ONE transaction so an import either fully succeeds or fully
 * rolls back.
 */
export const CATALOGUE_TABLES = [
  "exercises",
  "exerciseMedia",
  "exerciseRelations",
  "equipment",
  "appSettings",
] as const;

/** Tables involved in profile bootstrap. */
export const PROFILE_TABLES = ["profiles", "appSettings"] as const;

export function sessionTransaction<T>(
  db: FormeDatabase,
  scope: () => Promise<T>,
): Promise<T> {
  return db.transaction("rw", [...SESSION_TABLES], scope);
}

export function catalogueTransaction<T>(
  db: FormeDatabase,
  scope: () => Promise<T>,
): Promise<T> {
  return db.transaction("rw", [...CATALOGUE_TABLES], scope);
}

export function profileTransaction<T>(
  db: FormeDatabase,
  scope: () => Promise<T>,
): Promise<T> {
  return db.transaction("rw", [...PROFILE_TABLES], scope);
}

export function settingsTransaction<T>(
  db: FormeDatabase,
  scope: () => Promise<T>,
): Promise<T> {
  return db.transaction("rw", [db.appSettings], scope);
}
