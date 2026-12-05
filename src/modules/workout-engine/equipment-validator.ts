import type { ExerciseRecord } from "@/core/types/exercise";
import {
  canonicalEquipmentFromSlug,
  IMPROVISED_LOAD_PATTERNS,
  resolveInventory,
  UNSTABLE_SURFACE_SLUGS,
} from "@/core/domain/equipment-taxonomy";
import type { MovementPattern } from "@/core/types/exercise";

/**
 * Equipment validator + safety rules (Phase 2C).
 *
 * Matching rules:
 * - An exercise is available only when EVERY source equipment requirement
 *   resolves to a canonical bucket present in the resolved inventory. Buckets
 *   are never treated as interchangeable.
 * - Unstable surfaces (bosu/stability ball) are excluded from GENERATED
 *   programmes — the engine cannot verify how an exercise loads them.
 * - Improvised loads (household/backpack/water bottles) are allowed only for
 *   patterns where the loading arrangement is reasonably stable, and always
 *   carry explicit light-load guidance.
 */

export interface EquipmentVerdict {
  available: boolean;
  /** Canonical requirements that are NOT satisfied by the inventory. */
  missing: string[];
  /** True when any requirement is an unstable surface (excluded from generation). */
  unstableSurface: boolean;
  /** True when the exercise relies on an improvised load. */
  usesImprovisedLoad: boolean;
  /** Load guidance override the UI must show (improvised loads only). */
  loadGuidance?: string;
}

export function exerciseEquipmentVerdict(
  exercise: ExerciseRecord,
  inventoryIds: readonly string[],
): EquipmentVerdict {
  const inventory = resolveInventory(inventoryIds);
  const slugs = exercise.equipmentSlugs;
  if (slugs.length === 0) {
    return { available: true, missing: [], unstableSurface: false, usesImprovisedLoad: false };
  }
  const missing: string[] = [];
  let unstableSurface = false;
  let usesImprovisedLoad = false;
  for (const slug of slugs) {
    if (UNSTABLE_SURFACE_SLUGS.includes(slug)) {
      unstableSurface = true;
    }
    const canonical = canonicalEquipmentFromSlug(slug);
    if (!inventory.has(canonical)) {
      missing.push(canonical);
    }
    if (
      canonical === "eq:household" ||
      canonical === "eq:backpack" ||
      canonical === "eq:water_bottles"
    ) {
      usesImprovisedLoad = true;
    }
  }
  return { available: missing.length === 0, missing, unstableSurface, usesImprovisedLoad };
}

/**
 * Engine-safety filter: is this exercise selectable for a pattern slot?
 * Returns a reason string when it must be excluded (empty when fine).
 */
export function engineExclusionReason(
  exercise: ExerciseRecord,
  inventoryIds: readonly string[],
  slotPattern: MovementPattern,
): string {
  const verdict = exerciseEquipmentVerdict(exercise, inventoryIds);
  if (verdict.unstableSurface) {
    return "unstable surface — loading cannot be verified, excluded for safety";
  }
  if (verdict.usesImprovisedLoad && !IMPROVISED_LOAD_PATTERNS.includes(slotPattern)) {
    return "improvised load not appropriate for this pattern";
  }
  if (!verdict.available) {
    return "equipment not available";
  }
  return "";
}

/**
 * Olympic lifts require qualified coaching — excluded from generated
 * programmes by policy (the catalogue's `olympic` category). Plyometrics are
 * capped per session by the experience parameters.
 */
export function isOlympicLift(exercise: ExerciseRecord): boolean {
  return exercise.sourceMeta?.category === "olympic";
}

export function isPlyometric(exercise: ExerciseRecord): boolean {
  return exercise.sourceMeta?.category === "plyometrics";
}
