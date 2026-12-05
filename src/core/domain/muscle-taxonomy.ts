/**
 * Canonical muscle taxonomy (Phase 2B).
 *
 * Built over the 29 primary-muscle slugs actually published by RepDB schema
 * v3 (verified against the live dataset 2026-11-25). Stable ids equal the
 * source slugs so imports round-trip without a mapping table; display names
 * and groups are presentation-only (localisation-ready: swap the label map).
 *
 * Groups are a presentation taxonomy — they must NOT be read as biomechanical
 * claims (e.g. "legs" covers different roles; the engine reasons on movement
 * patterns and per-muscle workload, not on group equality).
 */

export type MuscleGroup =
  | "chest"
  | "back"
  | "shoulders"
  | "arms"
  | "core"
  | "legs"
  | "lower_legs"
  | "full_body"
  | "other";

export interface MuscleInfo {
  /** Stable id (== source slug). */
  id: string;
  /** English display name. */
  name: string;
  group: MuscleGroup;
}

export const MUSCLE_TAXONOMY: readonly MuscleInfo[] = Object.freeze([
  { id: "pectoralis_major", name: "Chest", group: "chest" },
  { id: "latissimus_dorsi", name: "Lats", group: "back" },
  { id: "trapezius", name: "Traps", group: "back" },
  { id: "rhomboids", name: "Rhomboids", group: "back" },
  { id: "erector_spinae", name: "Lower back", group: "back" },
  { id: "anterior_deltoid", name: "Front delts", group: "shoulders" },
  { id: "lateral_deltoid", name: "Side delts", group: "shoulders" },
  { id: "posterior_deltoid", name: "Rear delts", group: "shoulders" },
  { id: "infraspinatus_teres_minor", name: "Rotator cuff", group: "shoulders" },
  { id: "biceps_brachii", name: "Biceps", group: "arms" },
  { id: "brachialis", name: "Brachialis", group: "arms" },
  { id: "triceps_brachii", name: "Triceps", group: "arms" },
  { id: "brachioradialis", name: "Brachioradialis", group: "arms" },
  { id: "forearm_flexors", name: "Forearm flexors", group: "arms" },
  { id: "forearm_extensors", name: "Forearm extensors", group: "arms" },
  { id: "rectus_abdominis", name: "Abs", group: "core" },
  { id: "transverse_abdominis", name: "Deep core", group: "core" },
  { id: "obliques", name: "Obliques", group: "core" },
  { id: "hip_flexors", name: "Hip flexors", group: "core" },
  { id: "quadratus_lumborum", name: "QL (lower back)", group: "core" },
  { id: "quadriceps", name: "Quads", group: "legs" },
  { id: "hamstrings", name: "Hamstrings", group: "legs" },
  { id: "gluteus_maximus", name: "Glutes", group: "legs" },
  { id: "gluteus_medius", name: "Glute medius", group: "legs" },
  { id: "adductors", name: "Adductors", group: "legs" },
  { id: "abductors", name: "Abductors", group: "legs" },
  { id: "gastrocnemius", name: "Calves", group: "lower_legs" },
  { id: "soleus", name: "Soleus", group: "lower_legs" },
  { id: "tibialis_anterior", name: "Tibialis anterior", group: "lower_legs" },
]);

const BY_ID = new Map(MUSCLE_TAXONOMY.map((m) => [m.id, m]));

/** Display name for a muscle slug; unknown slugs render humanised, never invented. */
export function muscleLabel(slug: string): string {
  const known = BY_ID.get(slug);
  if (known) return known.name;
  return slug
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function muscleGroup(slug: string): MuscleGroup {
  return BY_ID.get(slug)?.group ?? "other";
}

/** Muscles of one group (stable order). */
export function musclesInGroup(group: MuscleGroup): MuscleInfo[] {
  return MUSCLE_TAXONOMY.filter((m) => m.group === group);
}

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  arms: "Arms",
  core: "Core",
  legs: "Legs",
  lower_legs: "Lower legs",
  full_body: "Full body",
  other: "Other",
};
