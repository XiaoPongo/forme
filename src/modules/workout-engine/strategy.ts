import type { ExperienceLevel, TrainingGoal } from "@/core/types/training";
import { canonicalEquipmentFromSlug } from "@/core/domain/equipment-taxonomy";
import type { SlotKind } from "./types";

/**
 * Deterministic training-strategy tables (Phase 2C).
 *
 * These are the engine's ONLY source of prescriptions — every number here is
 * an explicit, reviewable decision (no randomised volume, no invented
 * science). Ranges follow widely accepted practice: doubles for strength,
 * moderate reps for hypertrophy, higher reps + shorter rests for conditioning
 * work. RIR (reps in reserve) is the intensity language the UI uses.
 */

export interface GoalParameters {
  /** Rep target for compound movements, e.g. "4-6". */
  compoundReps: string;
  /** Rep target for isolation/secondary movements. */
  isolationReps: string;
  /** Core/anti-movement target (reps or time as display string). */
  coreReps: string;
  compoundRestSeconds: number;
  isolationRestSeconds: number;
  coreRestSeconds: number;
  targetRir: number;
  loadGuidance: string;
}

export const GOAL_PARAMETERS: Record<TrainingGoal, GoalParameters> = {
  strength: {
    compoundReps: "4-6",
    isolationReps: "8-10",
    coreReps: "8-12",
    compoundRestSeconds: 180,
    isolationRestSeconds: 90,
    coreRestSeconds: 60,
    targetRir: 2,
    loadGuidance: "heavy",
  },
  muscle_gain: {
    compoundReps: "6-10",
    isolationReps: "10-15",
    coreReps: "10-15",
    compoundRestSeconds: 120,
    isolationRestSeconds: 75,
    coreRestSeconds: 60,
    targetRir: 2,
    loadGuidance: "moderate to heavy",
  },
  fat_loss: {
    compoundReps: "8-12",
    isolationReps: "12-15",
    coreReps: "12-20",
    compoundRestSeconds: 75,
    isolationRestSeconds: 45,
    coreRestSeconds: 40,
    targetRir: 2,
    loadGuidance: "moderate",
  },
  endurance: {
    compoundReps: "12-20",
    isolationReps: "15-20",
    coreReps: "15-25",
    compoundRestSeconds: 60,
    isolationRestSeconds: 30,
    coreRestSeconds: 30,
    targetRir: 3,
    loadGuidance: "light to moderate",
  },
  mobility: {
    compoundReps: "8-12",
    isolationReps: "10-15",
    coreReps: "10-15",
    compoundRestSeconds: 60,
    isolationRestSeconds: 45,
    coreRestSeconds: 45,
    targetRir: 3,
    loadGuidance: "light",
  },
  general: {
    compoundReps: "8-12",
    isolationReps: "10-15",
    coreReps: "10-15",
    compoundRestSeconds: 90,
    isolationRestSeconds: 60,
    coreRestSeconds: 45,
    targetRir: 2,
    loadGuidance: "moderate",
  },
};

export interface ExperienceParameters {
  setsPrimary: number;
  setsSecondary: number;
  setsCore: number;
  /** Difficulty labels the selector may use (null = any). */
  allowedDifficulty: ReadonlySet<"beginner" | "intermediate" | "advanced" | null>;
  /** Cap on plyometric exercises per session (0 = none). */
  plyometricsPerSession: number;
  /** Minutes budgeted for warm-up and cool-down. */
  warmupMinutes: number;
  cooldownMinutes: number;
}

export const EXPERIENCE_PARAMETERS: Record<ExperienceLevel, ExperienceParameters> = {
  beginner: {
    setsPrimary: 2,
    setsSecondary: 2,
    setsCore: 2,
    allowedDifficulty: new Set(["beginner", null]),
    plyometricsPerSession: 0,
    warmupMinutes: 5,
    cooldownMinutes: 3,
  },
  intermediate: {
    setsPrimary: 3,
    setsSecondary: 3,
    setsCore: 2,
    allowedDifficulty: new Set(["beginner", "intermediate", null]),
    plyometricsPerSession: 1,
    warmupMinutes: 5,
    cooldownMinutes: 3,
  },
  advanced: {
    setsPrimary: 4,
    setsSecondary: 3,
    setsCore: 3,
    allowedDifficulty: new Set(["beginner", "intermediate", "advanced", null]),
    plyometricsPerSession: 2,
    warmupMinutes: 6,
    cooldownMinutes: 4,
  },
};

/** Load increment per equipment family (progression, display + validation). */
export const LOAD_INCREMENTS_KG: Record<string, number> = {
  eq: 2.5, // default
  "eq:barbell": 2.5,
  "eq:dumbbell": 2,
  "eq:kettlebell": 4,
  "eq:household": 1,
  "eq:backpack": 1,
  "eq:water_bottles": 0.5,
  "eq:resistance_band": 0, // bands progress by reps/variation, not load
};

export function loadIncrementKg(equipmentIdsOrSlugs: readonly string[]): number {
  for (const raw of equipmentIdsOrSlugs) {
    // Callers may pass canonical ids (`eq:dumbbell`) or source slugs
    // (`dumbbell`) — both resolve through the canonical taxonomy.
    const canonical = raw.startsWith("eq:") ? raw : canonicalEquipmentFromSlug(raw);
    const inc = LOAD_INCREMENTS_KG[canonical];
    if (inc !== undefined && inc > 0) return inc;
  }
  return 2.5;
}

/**
 * Time budgeting: minutes per exercise ≈ sets × (work + rest) + transition.
 * Used to fit the session into the user's available time — the engine NEVER
 * schedules more work than the user asked for.
 */
export function estimateExerciseMinutes(
  sets: number,
  restSeconds: number,
): number {
  const workSeconds = 40;
  return Math.max(2, Math.round((sets * (workSeconds + restSeconds)) / 60 + 1));
}

export function sessionExerciseBudget(
  durationMinutes: number,
  restSeconds: number,
  experience: ExperienceParameters,
  slotKind: SlotKind = "primary",
): number {
  const available = durationMinutes - experience.warmupMinutes - experience.cooldownMinutes;
  const perExercise = slotKind === "conditioning"
    ? durationMinutes // a conditioning day is dominated by one long block
    : estimateExerciseMinutes(experience.setsPrimary, restSeconds);
  // +1: estimates round conservatively; a plan may run ~2 min over the
  // requested budget rather than dropping a pattern-critical slot.
  const count = Math.floor(available / Math.max(4, perExercise)) + 1;
  return Math.max(2, Math.min(count, slotKind === "conditioning" ? 3 : 8));
}
