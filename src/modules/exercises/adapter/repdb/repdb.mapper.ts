import {
  REPODB_MEDIA_ATTRIBUTION,
  REPODB_SOURCE,
} from "@/core/constants/repdb";
import { deriveExerciseType, deriveMovementPattern } from "@/core/domain/taxonomy";
import { CURATED_MOVEMENT_PATTERNS } from "@/core/domain/curated-movement";
import type { ExerciseCatalogueInput, ExerciseCategory } from "@/core/types/exercise";
import type { RepdbExercise } from "@/core/types/repdb";
import { parseRepdbExercise } from "./repdb.schema";

/**
 * RepDB → FORME mapper: the validation/transformation boundary.
 *
 * Mapping rules (deterministic, documented, unit-tested):
 * - `id` → `slug` (the dataset's ids are already lowercase slugs like `90-90-hold`).
 * - `name_en` → `name`; `description_en` → `description`.
 * - Category/force/mechanic/difficulty degrade to FORME's closed enums or
 *   `null` when the source value is unknown — never guessed.
 * - Source facts (`is_unilateral`, `is_bodyweight`) map 1:1; absent → null.
 * - FORME taxonomy (`movementPattern`, `exerciseType`) is derived ONLY by the
 *   documented rules in core/domain/taxonomy.ts and the reviewed curated map
 *   (core/domain/curated-movement.ts, explicit entries from the live dataset)
 *   — unknown stays null, never guessed.
 * - `impactLevel` and `progressionFamily` have no source fact → always null
 *   (they are FORME-side classifications, assigned later, never invented here).
 * - `sourceMeta` preserves the raw source strings verbatim.
 * - `images.flat.{start,peak}` → two image media rows with remote URLs resolved
 *   against `REPODB_SOURCE.imagesBaseUrl`, carrying the REQUIRED attribution string.
 */

const CATEGORY_MAP: Record<string, ExerciseCategory> = {
  strength: "strength",
  stretching: "stretching",
  cardio: "cardio",
  mobility: "mobility",
};

const FORCE_MAP: Record<string, "push" | "pull" | "static"> = {
  push: "push",
  pull: "pull",
  static: "static",
};

const MECHANIC_MAP: Record<string, "compound" | "isolation"> = {
  compound: "compound",
  isolation: "isolation",
};

const DIFFICULTY_MAP: Record<string, "beginner" | "intermediate" | "advanced"> = {
  beginner: "beginner",
  intermediate: "intermediate",
  advanced: "advanced",
};

function mapOr<T>(value: string | undefined, map: Record<string, T>): T | null {
  if (!value) return null;
  return map[value] ?? null;
}

/** Raw source strings preserved verbatim (audit trail on every record). */
function buildSourceMeta(entry: RepdbExercise): Record<string, string> {
  const meta: Record<string, string> = { category: entry.category };
  if (entry.force_type) meta.force_type = entry.force_type;
  if (entry.mechanic) meta.mechanic = entry.mechanic;
  if (entry.difficulty) meta.difficulty = entry.difficulty;
  if (entry.body_part) meta.body_part = entry.body_part;
  if (entry.equipment) meta.equipment = entry.equipment;
  return meta;
}

export function mapRepdbExercise(entry: RepdbExercise): ExerciseCatalogueInput {
  const media: ExerciseCatalogueInput["media"] = [];
  const flat = entry.images?.flat;
  if (flat?.start) {
    media.push({
      kind: "image",
      variant: "start",
      remoteUrl: new URL(flat.start, REPODB_SOURCE.imagesBaseUrl).toString(),
      mimeType: "image/webp",
      attribution: REPODB_MEDIA_ATTRIBUTION,
    });
  }
  if (flat?.peak) {
    media.push({
      kind: "image",
      variant: "peak",
      remoteUrl: new URL(flat.peak, REPODB_SOURCE.imagesBaseUrl).toString(),
      mimeType: "image/webp",
      attribution: REPODB_MEDIA_ATTRIBUTION,
    });
  }

  const category = mapOr(entry.category, CATEGORY_MAP) ?? "other";
  const mechanic = mapOr(entry.mechanic, MECHANIC_MAP);

  return {
    name: entry.name_en,
    slug: entry.id,
    description: entry.description_en ?? null,
    category,
    forceType: mapOr(entry.force_type, FORCE_MAP),
    mechanic,
    difficulty: mapOr(entry.difficulty, DIFFICULTY_MAP),
    bodyPart: entry.body_part ?? null,
    primaryMuscles: entry.primary_muscles ?? [],
    secondaryMuscles: entry.secondary_muscles ?? [],
    equipmentSlugs: entry.equipment ? [entry.equipment] : [],
    goals: entry.goals ?? [],
    tags: entry.tags ?? [],
    instructions: entry.instructions_en ?? [],
    isUnilateral: entry.is_unilateral ?? null,
    isBodyweight: entry.is_bodyweight ?? null,
    movementPattern:
      CURATED_MOVEMENT_PATTERNS[entry.id] ?? deriveMovementPattern(category),
    exerciseType: deriveExerciseType(category, mechanic),
    impactLevel: null, // no source fact — FORME-side classification, later
    progressionFamily: null, // no source fact — engine/user assignment, later
    sourceMeta: buildSourceMeta(entry),
    source: REPODB_SOURCE.id,
    sourceId: entry.id,
    sourceLicense: REPODB_SOURCE.license.name,
    media,
  };
}

/**
 * Map a raw catalogue entry: parse (strict) → transform (tolerant).
 * Throws a ZodError carrying the exact JSON path on malformed entries.
 */
export function mapRawRepdbEntry(raw: unknown): ExerciseCatalogueInput {
  return mapRepdbExercise(parseRepdbExercise(raw));
}
