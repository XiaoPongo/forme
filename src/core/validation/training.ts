import { z } from "zod";
import { isoDateTimeSchema, localDateSchema, optionalNullableString } from "./primitives";
import {
  EXPERIENCE_LEVELS,
  TRAINING_ENVIRONMENTS,
  TRAINING_GOALS,
  type CardioActivity,
} from "@/core/types/training";
import { MOVEMENT_PATTERNS } from "@/core/types/exercise";
import {
  CANONICAL_EQUIPMENT_IDS,
} from "@/core/domain/equipment-taxonomy";

/**
 * Engine-facing query/filter vocabulary (Phase 2B discovery + Phase 2C engine).
 * Both the library UI and the engine validate against the same closed
 * vocabularies defined in core/types.
 */

export const movementPatternSchema = z.enum(MOVEMENT_PATTERNS);
export const trainingGoalSchema = z.enum(TRAINING_GOALS);
export const experienceLevelSchema = z.enum(EXPERIENCE_LEVELS);
export const trainingEnvironmentSchema = z.enum(TRAINING_ENVIRONMENTS);

export const canonicalEquipmentIdSchema = z.string().refine(
  (id) => CANONICAL_EQUIPMENT_IDS.includes(id),
  { message: "Unknown canonical equipment id" },
);

// ---------------------------------------------------------------------------
// Training profile (Phase 2B personalisation)
// ---------------------------------------------------------------------------

export const trainingProfileInputSchema = z.object({
  primaryGoal: trainingGoalSchema,
  secondaryGoals: z.array(trainingGoalSchema).max(3).default([]),
  experience: experienceLevelSchema,
  equipmentIds: z.array(canonicalEquipmentIdSchema).max(30).default([]),
  daysPerWeek: z.number().int().min(1).max(7).default(3),
  sessionDurationMinutes: z.number().int().min(15).max(120).default(45),
  preferredDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  environment: trainingEnvironmentSchema.default("home"),
  avoidPatterns: z.array(movementPatternSchema).max(6).default([]),
  avoidExerciseIds: z.array(z.string().min(1)).max(100).default([]),
  limitationNote: optionalNullableString(1000),
  dislikedExerciseIds: z.array(z.string().min(1)).max(200).default([]),
  preferredExerciseIds: z.array(z.string().min(1)).max(200).default([]),
});

export type TrainingProfileInput = z.infer<typeof trainingProfileInputSchema>;

// ---------------------------------------------------------------------------
// Programme prescriptions (Phase 2C) — embedded in workout day templates
// ---------------------------------------------------------------------------

export const PROGRESSION_RULES = [
  "double_progression",
  "reps",
  "load",
  "duration",
  "distance",
  "tempo",
] as const;
export const progressionRuleSchema = z.enum(PROGRESSION_RULES);

const cardioPrescriptionSchema = z.object({
  activityHint: z.string().min(1).max(40),
  targetMinutes: z.number().int().min(5).max(180),
  targetDistanceMeters: z.number().min(100).max(500000).nullable().optional(),
  intensityNote: z.string().max(200).nullable().optional(),
});

export const plannedExerciseSchema = z.object({
  exerciseId: z.string().min(1),
  orderIndex: z.number().int().min(0).max(30),
  targetSets: z.number().int().min(1).max(10),
  /** Display rep target, e.g. "8-10" or "AMRAP". */
  targetReps: z.string().min(1).max(20).nullable(),
  targetRestSeconds: z.number().int().min(15).max(300),
  /** Target RIR (reps in reserve) for intensity guidance. */
  targetRir: z.number().int().min(0).max(5).nullable().optional(),
  /** Load guidance for display, e.g. "light", "moderate", "heavy". */
  loadGuidance: z.string().max(40).nullable().optional(),
  progressionRule: progressionRuleSchema,
  prescriptionType: z.enum(["strength", "cardio", "mobility"]),
  cardio: cardioPrescriptionSchema.nullable().optional(),
  /** Why this slot exists (pattern coverage), shown in the UI. */
  slotPattern: movementPatternSchema.nullable().optional(),
  slotLabel: z.string().max(60).nullable().optional(),
  notes: z.string().max(300).nullable().optional(),
});

export type PlannedExercise = z.infer<typeof plannedExerciseSchema>;

// ---------------------------------------------------------------------------
// Cardio session input (Phase 3)
// ---------------------------------------------------------------------------

export const CARDIO_ACTIVITY_SCHEMA_VALUES = [
  "walking", "running", "cycling", "exercise_cycle", "rowing",
  "swimming", "elliptical", "stair_climber", "jump_rope", "other",
] as const satisfies readonly CardioActivity[];

export const cardioSessionInputSchema = z.object({
  profileId: z.string().min(1),
  activity: z.enum(CARDIO_ACTIVITY_SCHEMA_VALUES),
  exerciseId: z.string().min(1).nullable().optional(),
  startedAt: isoDateTimeSchema,
  durationMinutes: z.number().min(1).max(600),
  distanceMeters: z.number().min(0).max(500000).nullable().optional(),
  effort: z.number().int().min(1).max(10).nullable().optional(),
  localDate: localDateSchema,
  utcOffsetMinutes: z.number().int().min(-840).max(840),
  notes: optionalNullableString(1000),
});

export type CardioSessionInput = z.infer<typeof cardioSessionInputSchema>;

