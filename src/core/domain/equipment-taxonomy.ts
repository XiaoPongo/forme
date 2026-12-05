/**
 * Canonical equipment taxonomy (Phase 2B).
 *
 * The catalogue publishes source equipment slugs (65 distinct slugs in RepDB
 * schema v3); the user's inventory is expressed in CANONICAL buckets so
 * availability matching works across sources. Buckets are deliberately NOT
 * treated as interchangeable: an exercise requiring a barbell is not satisfied
 * by dumbbells. Mapping slug → bucket is deterministic and reviewable.
 *
 * Safety model (engine policy, see modules/workout-engine/equipment-validator):
 * - `improvised` loads (household objects, backpack, water bottles) are only
 *   suggested for patterns where the loading arrangement is reasonably stable
 *   (carries, squats, hinges, lunges) with explicit light-load guidance.
 * - `unstable` surfaces (bosu/stability ball) are excluded from generated
 *   programmes entirely — loading them is never recommended.
 */

export type CanonicalEquipmentCategory =
  | "bodyweight"
  | "free_weights"
  | "machines"
  | "cables"
  | "bands"
  | "cardio"
  | "household"
  | "accessories";

export type LoadStability = "stable" | "improvised" | "unstable";

export interface CanonicalEquipment {
  /** Stable id used in inventories and exercise requirement lists. */
  id: string;
  slug: string;
  name: string;
  category: CanonicalEquipmentCategory;
  /** Gym composite: user can declare access to a full gym instead of ticking every bucket. */
  gymOnly: boolean;
  loadStability: LoadStability;
}

const B = (id: string, slug: string, name: string, category: CanonicalEquipmentCategory, loadStability: LoadStability = "stable", gymOnly = false): CanonicalEquipment => ({ id, slug, name, category, loadStability, gymOnly });

export const CANONICAL_EQUIPMENT: readonly CanonicalEquipment[] = Object.freeze([
  B("eq:bodyweight", "bodyweight", "No equipment", "bodyweight"),
  B("eq:household", "household", "Household objects", "household", "improvised"),
  B("eq:backpack", "backpack", "Backpack (loaded)", "household", "improvised"),
  B("eq:water_bottles", "water_bottles", "Water bottles", "household", "improvised"),
  B("eq:resistance_band", "resistance_band", "Resistance bands", "bands"),
  B("eq:dumbbell", "dumbbell", "Dumbbells", "free_weights"),
  B("eq:kettlebell", "kettlebell", "Kettlebells", "free_weights"),
  B("eq:barbell", "barbell", "Barbell and plates", "free_weights"),
  B("eq:bench", "bench", "Bench", "free_weights", "stable", true),
  B("eq:pull_up_bar", "pull_up_bar", "Pull-up bar", "bodyweight"),
  B("eq:cable_machine", "cable_machine", "Cable machine", "cables", "stable", true),
  B("eq:machine", "machine", "Resistance machines", "machines", "stable", true),
  B("eq:suspension_trainer", "suspension_trainer", "Suspension trainer", "accessories"),
  B("eq:exercise_cycle", "exercise_cycle", "Exercise cycle", "cardio", "stable", true),
  B("eq:cardio_machine", "cardio_machine", "Cardio equipment (treadmill, rower, …)", "cardio", "stable", true),
  B("eq:accessories", "accessories", "Other accessories (ball, ab wheel, jump rope, …)", "accessories"),
  B("eq:full_gym", "full_gym", "Full gym access", "machines", "stable", true),
]);

export const CANONICAL_EQUIPMENT_IDS = CANONICAL_EQUIPMENT.map((e) => e.id);

const BY_ID = new Map(CANONICAL_EQUIPMENT.map((e) => [e.id, e]));

export function getCanonicalEquipment(id: string): CanonicalEquipment | null {
  return BY_ID.get(id) ?? null;
}

/** Human label for a canonical equipment id (unknown ids render as-is). */
export function equipmentLabel(id: string): string {
  return BY_ID.get(id)?.name ?? id.replace(/^eq:/, "").replace(/_/g, " ");
}

/**
 * RepDB equipment slug → canonical bucket. Complete over the 65 slugs
 * published by schema v3 (verified 2026-11-25). Unmapped slugs degrade to
 * `eq:accessories` at matching time — never silently to "no equipment".
 */
export const REPODB_EQUIPMENT_SLUG_MAP: Readonly<Record<string, string>> = Object.freeze({
  dumbbell: "eq:dumbbell",
  kettlebell: "eq:kettlebell",
  barbell: "eq:barbell",
  ez_bar: "eq:barbell",
  trap_bar: "eq:barbell",
  plates: "eq:barbell",
  flat_bench: "eq:bench",
  bench: "eq:bench",
  pull_up_bar: "eq:pull_up_bar",
  dip_station: "eq:pull_up_bar",
  cable: "eq:cable_machine",
  smith_machine: "eq:machine",
  leg_press: "eq:machine",
  hack_squat: "eq:machine",
  glute_ham_developer: "eq:machine",
  assisted_pullup_machine: "eq:machine",
  resistance_band: "eq:resistance_band",
  loop_band: "eq:resistance_band",
  suspension_trainer: "eq:suspension_trainer",
  rings: "eq:suspension_trainer",
  stationary_bike: "eq:exercise_cycle",
  air_bike: "eq:exercise_cycle",
  bicycle: "eq:exercise_cycle",
  treadmill: "eq:cardio_machine",
  elliptical: "eq:cardio_machine",
  rower: "eq:cardio_machine",
  ski_erg: "eq:cardio_machine",
  stair_climber: "eq:cardio_machine",
  ab_wheel: "eq:accessories",
  stability_ball: "eq:accessories",
  bosu_ball: "eq:accessories",
  medicine_ball: "eq:accessories",
  slam_ball: "eq:accessories",
  wall_ball: "eq:accessories",
  battle_rope: "eq:accessories",
  jump_rope: "eq:accessories",
  plyo_box: "eq:accessories",
  wrist_roller: "eq:accessories",
  sandbag: "eq:accessories",
  sled: "eq:accessories",
  climbing_rope: "eq:accessories",
});

/** Slugs ending in `_machine` (or these exact ones) map to `eq:machine`. */
const MACHINE_EXACT = new Set([
  "dip_machine", "lat_pulldown_machine", "chest_press_machine", "seated_row_machine",
  "chest_fly_machine", "pec_deck", "bicep_curl_machine", "preacher_curl_machine",
  "reverse_fly_machine", "tricep_extension_machine", "shoulder_press_machine",
  "ab_crunch_machine", "back_extension_machine", "leg_curl", "leg_extension",
  "hip_abduction_machine", "hip_adduction_machine", "hip_thrust_machine",
  "shrug_machine", "plate_loaded_lateral_raise_machine", "plate_loaded_dip_machine",
  "standing_calf_raise_machine", "seated_calf_raise_machine", "donkey_calf_raise_machine",
]);

/** Deterministic canonical id for a source equipment slug (never throws). */
export function canonicalEquipmentFromSlug(slug: string): string {
  if (REPODB_EQUIPMENT_SLUG_MAP[slug]) return REPODB_EQUIPMENT_SLUG_MAP[slug];
  if (MACHINE_EXACT.has(slug) || slug.endsWith("_machine")) return "eq:machine";
  return "eq:accessories";
}

/**
 * Patterns for which an IMPROVISED load (household/backpack/water bottles) is
 * a reasonably stable loading arrangement. Anything else with improvised
 * loads is excluded from generated programmes (documented, not silent).
 */
export const IMPROVISED_LOAD_PATTERNS: readonly string[] = Object.freeze([
  "carry", "squat", "hinge", "lunge",
]);

/** Resolve an inventory into a concrete set of available equipment ids. */
export function resolveInventory(inventoryIds: readonly string[]): Set<string> {
  const resolved = new Set<string>(["eq:bodyweight"]);
  for (const id of inventoryIds) {
    if (id === "eq:full_gym") {
      // Full gym: all free weights, machines, cables, cardio and a bench.
      // Bands/suspension trainers/accessories are NOT implied (personal kit).
      for (const e of CANONICAL_EQUIPMENT) {
        if (
          e.category === "free_weights" ||
          e.category === "machines" ||
          e.category === "cables" ||
          e.category === "cardio" ||
          e.id === "eq:bench"
        ) {
          resolved.add(e.id);
        }
      }
      continue;
    }
    resolved.add(id);
  }
  return resolved;
}

/**
 * Source equipment slugs that are UNSTABLE SURFACES — exercises using them are
 * excluded from generated programmes (loading an unstable surface is unsafe;
 * bodyweight use is fine, but the engine cannot verify how an exercise loads).
 */
export const UNSTABLE_SURFACE_SLUGS: readonly string[] = Object.freeze([
  "bosu_ball", "stability_ball",
]);
