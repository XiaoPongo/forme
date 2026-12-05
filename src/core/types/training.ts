import type { BaseRecord, LocalDate } from "./common";
import type { MovementPattern } from "./exercise";

/**
 * Training personalisation (Phase 2B). One record per profile — created during
 * onboarding and edited any time later. Everything here influences FUTURE
 * programme generation only; completed sessions are never rewritten.
 */

export const TRAINING_GOALS = [
  "fat_loss",
  "muscle_gain",
  "strength",
  "endurance",
  "mobility",
  "general",
] as const;
export type TrainingGoal = (typeof TRAINING_GOALS)[number];

export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const TRAINING_ENVIRONMENTS = ["home", "gym", "outdoor", "mixed", "travel"] as const;
export type TrainingEnvironment = (typeof TRAINING_ENVIRONMENTS)[number];

export interface TrainingProfileRecord extends BaseRecord {
  /** Unique per profile (`&profileId` in Dexie). */
  profileId: string;
  primaryGoal: TrainingGoal;
  secondaryGoals: TrainingGoal[];
  experience: ExperienceLevel;
  /** Canonical equipment ids (see core/domain/equipment-taxonomy.ts). */
  equipmentIds: string[];
  /** Preferred weekly frequency 1–7 (advisory; the engine adapts to reality). */
  daysPerWeek: number;
  /** Typical session budget in minutes (15–120). */
  sessionDurationMinutes: number;
  /** Preferred weekdays, 0=Sunday … 6=Saturday. Empty = no day preference. */
  preferredDays: number[];
  environment: TrainingEnvironment;
  /** Movement patterns the user wants to avoid (e.g. due to an injury). */
  avoidPatterns: MovementPattern[];
  /** Exercise ids explicitly excluded from generation. */
  avoidExerciseIds: string[];
  /**
   * Free-text limitations as stated by the user. FORME never diagnoses and
   * never interprets this medically — it is shown back verbatim and treated as
   * "be conservative" context by the recovery rules.
   */
  limitationNote: string | null;
  /** Exercises the user dislikes (deprioritised, used only if nothing else fits). */
  dislikedExerciseIds: string[];
  /** Exercises the user prefers (boosted in selection when eligible). */
  preferredExerciseIds: string[];
}

export const CARDIO_ACTIVITIES = [
  "walking",
  "running",
  "cycling",
  "exercise_cycle",
  "rowing",
  "swimming",
  "elliptical",
  "stair_climber",
  "jump_rope",
  "other",
] as const;
export type CardioActivity = (typeof CARDIO_ACTIVITIES)[number];

/** Standalone cardio session (Phase 3). Manual logging — no wearables, no GPS. */
export interface CardioSessionRecord extends BaseRecord {
  profileId: string;
  activity: CardioActivity;
  /** Optional link to a catalogue cardio exercise (e.g. "treadmill-running"). */
  exerciseId: string | null;
  startedAt: string;
  durationMinutes: number;
  distanceMeters: number | null;
  /** Subjective effort 1–10 (user-entered; never computed from heart rate). */
  effort: number | null;
  /** Local-day context (same convention as every daily record). */
  localDate: LocalDate;
  utcOffsetMinutes: number;
  notes: string | null;
}
