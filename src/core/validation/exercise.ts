import { z } from "zod";
import {
  FORME_EXERCISE_TYPES,
  MOVEMENT_PATTERNS,
  type ExerciseCatalogueInput,
  type ExerciseCategory,
  type ExerciseDifficulty,
  type ExerciseForceType,
  type ExerciseMechanic,
} from "@/core/types/exercise";
import { nonEmptyString, slugSchema } from "./primitives";

/**
 * Boundary schema for exercises arriving from a source adapter (RepDB or
 * future sources). The mapper produces this shape; the repository refuses
 * anything that does not validate.
 */

const nullableEnum = <T extends string>(values: [T, ...T[]]) =>
  z.enum(values).nullable() as unknown as z.ZodType<T | null>;

/** Equipment identifiers use snake_case in the source dataset (e.g. `ab_wheel`). */
const equipmentSlugSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/, {
    message: "Must be a lowercase snake_case or kebab-case slug",
  });

export const exerciseCategorySchema = z.enum([
  "strength",
  "stretching",
  "cardio",
  "mobility",
  "other",
]) satisfies z.ZodType<ExerciseCategory>;

export const exerciseCatalogueMediaSchema = z.object({
  kind: z.enum(["image", "video"]),
  variant: nonEmptyString(24),
  remoteUrl: z.string().min(1).max(2048),
  mimeType: z.string().max(80).nullable(),
  attribution: z.string().min(1).max(300),
});

export const exerciseCatalogueInputSchema = z.object({
  name: nonEmptyString(120),
  slug: slugSchema,
  description: z.string().max(4000).nullable(),
  category: exerciseCategorySchema,
  forceType: nullableEnum(["push", "pull", "static"]) satisfies z.ZodType<ExerciseForceType | null>,
  mechanic: nullableEnum(["compound", "isolation"]) satisfies z.ZodType<ExerciseMechanic | null>,
  difficulty: nullableEnum(["beginner", "intermediate", "advanced"]) satisfies z.ZodType<ExerciseDifficulty | null>,
  bodyPart: z.string().trim().min(1).max(60).nullable(),
  primaryMuscles: z.array(z.string().trim().min(1).max(60)).max(12),
  secondaryMuscles: z.array(z.string().trim().min(1).max(60)).max(12),
  equipmentSlugs: z.array(equipmentSlugSchema).max(10),
  goals: z.array(z.string().trim().min(1).max(40)).max(10),
  tags: z.array(z.string().trim().min(1).max(40)).max(15),
  instructions: z.array(z.string().trim().min(1).max(1000)).max(30),
  isUnilateral: z.boolean().nullable(),
  isBodyweight: z.boolean().nullable(),
  movementPattern: z.enum(MOVEMENT_PATTERNS).nullable(),
  exerciseType: z.enum(FORME_EXERCISE_TYPES).nullable(),
  impactLevel: z.enum(["low", "medium", "high"]).nullable(),
  progressionFamily: z.string().trim().min(1).max(80).nullable(),
  sourceMeta: z.record(z.string(), z.string().max(120)).nullable(),
  source: nonEmptyString(40),
  sourceId: z.string().trim().min(1).max(128),
  sourceLicense: z.string().max(200).nullable(),
  media: z.array(exerciseCatalogueMediaSchema).max(8),
});

export type ExerciseCatalogueInputLike = z.infer<typeof exerciseCatalogueInputSchema>;
export type ValidatedCatalogueInput = ExerciseCatalogueInput;
