import type { ExerciseRecord, MovementPattern } from "@/core/types/exercise";
import type { PlannedExercise } from "@/core/validation/training";
import type { TrainingProfileRecord } from "@/core/types/training";
import type {
  WorkoutExerciseRecord,
  WorkoutSessionRecord,
  WorkoutSetRecord,
} from "@/core/types/workout";
import type { RecoveryEntryRecord, SleepEntryRecord } from "@/core/types/wellbeing";

/**
 * Workout engine types (Phase 2C). The engine is DETERMINISTIC and PURE:
 * every module here is a function of its inputs — no React, no randomness
 * beyond a seeded, reproducible shuffle, no network. Every recommendation
 * carries a plain-language reason.
 */

/** Session graph as consumed by the engine (repos produce this shape). */
export interface SessionGraph {
  session: WorkoutSessionRecord;
  exercises: WorkoutExerciseRecord[];
  setsByExercise: Map<string, WorkoutSetRecord[]>;
}

export interface EngineInput {
  profileId: string;
  training: TrainingProfileRecord;
  /** Full catalogue (non-deprecated). */
  catalogue: ExerciseRecord[];
  /** Recent completed sessions, newest first (bounded, e.g. 30). */
  recentSessions: SessionGraph[];
  recovery: {
    latestRecovery: RecoveryEntryRecord | null;
    lastSleep: SleepEntryRecord | null;
  };
  /** Local date the programme starts on (YYYY-MM-DD). */
  startDate: string;
  /** Stable seed — same seed + same inputs ⇒ same programme (testability). */
  seed: string;
  /** Why this version is being created (recorded on the plan). */
  changeReason: string;
  supersededPlanId?: string | null;
}

export type SlotKind = "primary" | "secondary" | "core" | "conditioning" | "mobility";

export interface PatternSlot {
  pattern: MovementPattern;
  kind: SlotKind;
  label: string;
  /** Muscle ids the slot should prefer (isolation hints). */
  muscleFocus: string[];
}

export interface PlannedDay {
  dayIndex: number;
  name: string;
  focus: string;
  slots: PatternSlot[];
  estimatedMinutes: number;
  /** Session-type-specific warm-up guidance (deterministic, not generic-mandatory). */
  warmup: string;
  /** Optional cool-down guidance. */
  cooldown: string;
}

export type SplitKind =
  | "full_body"
  | "upper_lower"
  | "push_pull_legs"
  | "cardio_focused"
  | "mobility_focused";

export interface CoverageAssessment {
  /** Pattern → number of weekly prescriptions (classified exercises only). */
  weeklyPatternCounts: Record<string, number>;
  /** Patterns expected for the goal/frequency that the plan does NOT cover. */
  missing: string[];
  /** Patterns prescribed far beyond useful frequency. */
  excessive: string[];
  /** Prescriptions filled by muscle-fallback because no classified exercise matched. */
  fallbackCount: number;
  /** Honest scope note — never claims full muscular balance. */
  note: string;
}

export interface ProgrammePlan {
  split: SplitKind;
  splitExplanation: string;
  days: PlannedDay[];
  coverage: CoverageAssessment;
  prescriptions: PlannedExercise[][];
  /** Plain-language decisions the engine made (why this plan looks like this). */
  reasons: string[];
  warnings: string[];
  estimatedMinutesPerDay: number;
}

/** One concrete recommendation from the progression engine. */
export interface ProgressionRecommendation {
  exerciseId: string;
  prescriptionIndex: number;
  dayIndex: number;
  rule: PlannedExercise["progressionRule"];
  action: "increase_load" | "increase_reps" | "advance_variation" | "hold" | "increase_duration" | "increase_distance";
  /** Display-ready detail, e.g. "+2.5 kg" or "5 → 6 reps per set". */
  detail: string;
  reason: string;
}

/** Recovery-based adjustment for ONE upcoming session. */
export interface RecoveryDecision {
  kind: "keep" | "lighter" | "reduce_intensity" | "rest";
  reasons: string[];
  /** Set reduction applied per exercise when `kind` is "lighter". */
  reduceSetsBy: number;
  /** RIR increase when intensity is reduced. */
  addRir: number;
}
