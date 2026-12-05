import { z } from "zod";
import { localDateSchema, nonEmptyString, optionalNullableString } from "./primitives";

/**
 * Future workout record boundaries. The workout engine (Phase 2) writes
 * sessions through these schemas — they are defined now so the data contract
 * is fixed before the engine exists, and so Phase 1 tests lock it in.
 */

export const workoutExerciseInputSchema = z.object({
  exerciseId: z.string().min(1),
  orderIndex: z.number().int().min(0).max(50),
  targetSets: z.number().int().min(1).max(20).nullable().optional(),
  /** Display target like `"8-10"` or `"AMRAP"`. */
  targetReps: z.string().trim().min(1).max(20).nullable().optional(),
  targetRestSeconds: z.number().int().min(0).max(600).nullable().optional(),
  notes: optionalNullableString(500),
});

export type WorkoutExerciseInput = z.infer<typeof workoutExerciseInputSchema>;

export const workoutSessionInputSchema = z.object({
  profileId: z.string().min(1),
  planId: z.string().min(1).nullable().optional(),
  dayId: z.string().min(1).nullable().optional(),
  name: nonEmptyString(120),
  localDate: localDateSchema,
  utcOffsetMinutes: z.number().int().min(-840).max(840),
  notes: optionalNullableString(1000),
  exercises: z.array(workoutExerciseInputSchema).min(1).max(30),
});

export type WorkoutSessionInput = z.infer<typeof workoutSessionInputSchema>;

export const workoutSetInputSchema = z.object({
  sessionExerciseId: z.string().min(1),
  setIndex: z.number().int().min(0).max(50),
  weightKg: z.number().min(0).max(1000).nullable().optional(),
  reps: z.number().int().min(0).max(1000).nullable().optional(),
  rpe: z.number().min(1).max(10).nullable().optional(),
  durationSeconds: z.number().int().min(0).max(36000).nullable().optional(),
  distanceMeters: z.number().min(0).max(500000).nullable().optional(),
  /** Reps in reserve (0–5) — preferred intensity feedback. */
  rir: z.number().int().min(0).max(5).nullable().optional(),
  isWarmup: z.boolean().optional(),
  notes: optionalNullableString(300),
});

export type WorkoutSetInput = z.infer<typeof workoutSetInputSchema>;
