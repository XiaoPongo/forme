import type { BaseRecord, ISODateTime, LocalDate, LocalDayContext } from "./common";

/**
 * Workout data model. Phase 1 ships the schema and repository only — the
 * workout engine and tracking UI arrive in Phase 2 (see BUILD_STATUS.md).
 */

export type WorkoutPlanStatus = "draft" | "active" | "archived";

export interface WorkoutPlanRecord extends BaseRecord {
  profileId: string;
  name: string;
  description: string | null;
  status: WorkoutPlanStatus;
  startDate: LocalDate | null;
  /** `manual` (user-built) or `generator` (deterministic engine, future). */
  source: "manual" | "generator";
}

export interface WorkoutDayRecord extends BaseRecord {
  planId: string;
  /** Ordering within the plan (0-based, repeatable week structure). */
  dayIndex: number;
  name: string | null;
  /** Free-form focus label, e.g. "Push", "Full body". */
  focus: string | null;
}

export type WorkoutSessionStatus = "active" | "completed" | "abandoned";

export interface WorkoutSessionRecord extends BaseRecord, LocalDayContext {
  profileId: string;
  planId: string | null;
  dayId: string | null;
  name: string;
  status: WorkoutSessionStatus;
  startedAt: ISODateTime;
  endedAt: ISODateTime | null;
  notes: string | null;
}

export interface WorkoutExerciseRecord extends BaseRecord {
  sessionId: string;
  exerciseId: string;
  /** Position of the exercise within the session (0-based). */
  orderIndex: number;
  targetSets: number | null;
  /** Rep target as a display string, e.g. `"8-10"` or `"AMRAP"`. */
  targetReps: string | null;
  targetRestSeconds: number | null;
  notes: string | null;
  /** Movement-pattern slot this prescription came from (Phase 2C, optional). */
  slotPattern?: string | null;
  /** Human slot label, e.g. "Horizontal push" (Phase 2C, optional). */
  slotLabel?: string | null;
  /** Load guidance carried from the prescription (Phase 2C, optional). */
  loadGuidance?: string | null;
}

export interface WorkoutSetRecord extends BaseRecord {
  sessionExerciseId: string;
  setIndex: number;
  weightKg: number | null;
  reps: number | null;
  /** Legacy 1–10 RPE (kept for compatibility; new code records RIR). */
  rpe: number | null;
  /** Reps in reserve 0–5 — preferred intensity feedback (Phase 2C). */
  rir: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  isWarmup: boolean;
  /** Optional per-set note. */
  notes: string | null;
  completedAt: ISODateTime;
}

/** Derived progress snapshot per exercise (rebuilt from sessions, never the source of truth). */
export interface ExerciseProgressRecord extends BaseRecord {
  profileId: string;
  exerciseId: string;
  scope: "alltime" | "period";
  /** e.g. `2026-W48` when scope is `period`; null for `alltime`. */
  periodKey: string | null;
  bestWeightKg: number | null;
  bestReps: number | null;
  estimatedOneRepMaxKg: number | null;
  totalVolumeKg: number | null;
}
