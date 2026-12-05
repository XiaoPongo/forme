import type { ExerciseCategory, FormeExerciseType, MovementPattern } from "@/core/types/exercise";
import { MOVEMENT_PATTERNS } from "@/core/types/exercise";

/**
 * Deterministic FORME taxonomy normalisation.
 *
 * These functions are the ONLY place source data becomes FORME taxonomy.
 * They derive values by explicit rules from declared source facts and return
 * `null` when no rule applies — classification is never invented.
 *
 * RepDB (schema_version 3) publishes: category, force_type, mechanic,
 * difficulty, body_part, equipment, goals, tags, is_unilateral, is_bodyweight.
 * It does NOT publish movement patterns or impact levels.
 */

/**
 * Movement pattern rule:
 * - `cardio` category → `cardio` (the pattern IS the category, 1:1).
 * - `mobility` category → `mobility` (1:1).
 * - strength/stretching/other → `null`. Assigning squat/hinge/push patterns
 *   to strength exercises requires real classification, not name guessing —
 *   a future curated mapping (user- or engine-curated, reviewable) may fill
 *   these in; until then they remain null.
 */
export function deriveMovementPattern(
  category: ExerciseCategory,
  _sourceMeta?: Record<string, string> | null,
): MovementPattern | null {
  void _sourceMeta;
  if (category === "cardio") return "cardio";
  if (category === "mobility") return "mobility";
  return null;
}

/**
 * Exercise type rule (deterministic, from declared mechanics):
 * - strength + compound → `compound_strength`
 * - strength + isolation → `isolation_strength`
 * - strength + unknown mechanic → `other` (not guessed)
 * - stretching → `stretch`; cardio → `cardio`; mobility → `mobility`
 */
export function deriveExerciseType(
  category: ExerciseCategory,
  mechanic: "compound" | "isolation" | null,
): FormeExerciseType {
  if (category === "strength") {
    if (mechanic === "compound") return "compound_strength";
    if (mechanic === "isolation") return "isolation_strength";
    return "other";
  }
  if (category === "stretching") return "stretch";
  if (category === "cardio") return "cardio";
  if (category === "mobility") return "mobility";
  return "other";
}

/** Runtime guard so unknown vocabulary cannot enter the database. */
export function isMovementPattern(value: string): value is MovementPattern {
  return (MOVEMENT_PATTERNS as readonly string[]).includes(value);
}

/**
 * Stable FORME equipment-catalogue id for a source equipment slug.
 * Deterministic so repeated imports upsert the same row instead of
 * duplicating it. Catalogue ids are namespaced (`cat:`) and never collide
 * with user-created equipment (UUID ids).
 */
export function canonicalEquipmentId(slug: string): string {
  return `cat:${slug}`;
}

/** Human-readable equipment name from a slug (`ab_wheel` → `Ab wheel`). */
export function equipmentDisplayName(slug: string): string {
  const words = slug.split(/[_-]+/).filter(Boolean);
  if (words.length === 0) return slug;
  const first = words[0] ?? slug;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...words.slice(1)].join(" ");
}
