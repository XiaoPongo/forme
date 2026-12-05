import type { BaseRecord } from "./common";

/**
 * Exercise catalogue data is SEPARATE from user data:
 * - `source` is `"repdb"` for imported catalogue exercises, `"user"` for
 *   exercises a user creates themselves (future feature).
 * - Catalogue updates are upsert-only. Exercises are never deleted when the
 *   catalogue is refreshed; historical workout records keep a stable
 *   `exerciseId` reference. Discontinued entries are flagged `isDeprecated`.
 *
 * Taxonomy design (Phase 1.1):
 * - Source facts (what the dataset actually declares) and FORME normalisation
 *   fields are kept APART. Normalised fields are derived by documented,
 *   deterministic rules (core/domain/taxonomy.ts); when no rule can derive a
 *   value the field stays `null` — nothing is invented and presented as a
 *   source fact.
 * - `sourceMeta` preserves the raw source strings for auditability.
 * - The workout engine consumes FORME fields only; it must not depend on RepDB.
 */

export type ExerciseCategory = "strength" | "stretching" | "cardio" | "mobility" | "other";
export type ExerciseForceType = "push" | "pull" | "static";
export type ExerciseMechanic = "compound" | "isolation";
export type ExerciseDifficulty = "beginner" | "intermediate" | "advanced";

/** FORME's source-independent movement-pattern vocabulary. */
export const MOVEMENT_PATTERNS = [
  "horizontal_push",
  "vertical_push",
  "horizontal_pull",
  "vertical_pull",
  "squat",
  "hinge",
  "lunge",
  "carry",
  "rotation",
  "anti_rotation",
  "anti_extension",
  "lateral_stability",
  "flexion",
  "extension",
  "locomotion",
  "cardio",
  "mobility",
  "flexibility",
] as const;
export type MovementPattern = (typeof MOVEMENT_PATTERNS)[number];

/** FORME's source-independent exercise type. */
export const FORME_EXERCISE_TYPES = [
  "compound_strength",
  "isolation_strength",
  "stretch",
  "cardio",
  "mobility",
  "other",
] as const;
export type FormeExerciseType = (typeof FORME_EXERCISE_TYPES)[number];

/** Perceived joint/landing impact. Sources do not publish this — stays null until classified. */
export type ImpactLevel = "low" | "medium" | "high";

/** Normalised, source-independent exercise stored in the `exercises` table. */
export interface ExerciseRecord extends BaseRecord {
  name: string;
  /** URL-safe identifier, unique per source. */
  slug: string;
  /** Long English description from the source (null when absent). */
  description: string | null;
  category: ExerciseCategory;
  forceType: ExerciseForceType | null;
  mechanic: ExerciseMechanic | null;
  difficulty: ExerciseDifficulty | null;
  /** Body part slug from the source catalogue (e.g. `upper_legs`). */
  bodyPart: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  /** Equipment slugs (e.g. `ab_wheel`); empty for bodyweight exercises. */
  equipmentSlugs: string[];
  /** Stable FORME equipment-catalogue ids matching `equipmentSlugs` (`cat:<slug>`). */
  canonicalEquipmentIds: string[];
  /** Training goals from the source (e.g. `hypertrophy`, `mobility`). */
  goals: string[];
  tags: string[];
  /** Step-by-step instructions (English). */
  instructions: string[];

  // --- Source facts (declared by the source dataset) ---
  isUnilateral: boolean | null;
  isBodyweight: boolean | null;

  // --- FORME normalisation (deterministic derivation; null when unknown) ---
  movementPattern: MovementPattern | null;
  exerciseType: FormeExerciseType | null;
  impactLevel: ImpactLevel | null;
  /** Identifier grouping a progression chain; engine/user-assigned, not a source fact. */
  progressionFamily: string | null;
  /** Raw source field values preserved verbatim for auditability. */
  sourceMeta: Record<string, string> | null;

  // --- Provenance ---
  /** Where this entry came from: `"repdb"` | `"user"` (future). */
  source: string;
  /** The exercise's id in the source catalogue (null for user-created). */
  sourceId: string | null;
  /** License name carried over from the source at import time. */
  sourceLicense: string | null;
  /** True when a catalogue refresh found the entry no longer published. */
  isDeprecated: boolean;
}

/** Row in `exerciseMedia` — one cached asset (image) for an exercise. */
export interface ExerciseMediaRecord {
  id: string;
  exerciseId: string;
  kind: "image" | "video";
  /** `start` | `peak` | `main` — position in the movement or default. */
  variant: string;
  /** Remote URL of the asset — part of the media identity key. */
  remoteUrl: string;
  /** Set once the asset has been downloaded into the offline media cache. */
  localCacheKey: string | null;
  mimeType: string | null;
  /** Attribution string carried over from the source (required for RepDB). */
  attribution: string;
}

/**
 * Media identity: exerciseId + variant + remoteUrl. Reconciliation preserves
 * the row (id + localCacheKey) when this identity is unchanged across imports.
 */
export function mediaIdentity(
  exerciseId: string,
  media: Pick<ExerciseMediaRecord, "variant" | "remoteUrl">,
): string {
  return `${exerciseId}|${media.variant}|${media.remoteUrl}`;
}

/** Row in `exerciseRelations` — links between catalogue exercises. */
export interface ExerciseRelationRecord {
  id: string;
  exerciseId: string;
  relatedExerciseId: string;
  relationType: "alternative" | "progression" | "regression";
}

/**
 * Input accepted by the exercise import boundary (`ExerciseRepository
 * .importCatalogue`). Built by the RepDB adapter's mapper from a validated
 * source entry — includes the FORME normalisation fields already derived.
 */
export interface ExerciseCatalogueInput {
  name: string;
  slug: string;
  description: string | null;
  category: ExerciseCategory;
  forceType: ExerciseForceType | null;
  mechanic: ExerciseMechanic | null;
  difficulty: ExerciseDifficulty | null;
  bodyPart: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipmentSlugs: string[];
  goals: string[];
  tags: string[];
  instructions: string[];
  isUnilateral: boolean | null;
  isBodyweight: boolean | null;
  movementPattern: MovementPattern | null;
  exerciseType: FormeExerciseType | null;
  impactLevel: ImpactLevel | null;
  progressionFamily: string | null;
  sourceMeta: Record<string, string> | null;
  source: string;
  sourceId: string;
  sourceLicense: string | null;
  media: Array<{
    kind: "image" | "video";
    variant: string;
    remoteUrl: string;
    mimeType: string | null;
    attribution: string;
  }>;
}
