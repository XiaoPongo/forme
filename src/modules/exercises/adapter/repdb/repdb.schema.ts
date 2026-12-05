import { z } from "zod";
import type { RepdbDatasetEnvelope, RepdbExercise } from "@/core/types/repdb";

/**
 * Zod validation of the RepDB wire format (verified against
 * https://exercise-dataset.com/exercises.json, schema_version 3).
 *
 * The schemas are deliberately TOLERANT: unknown fields are stripped (the
 * dataset adds fields across versions) and unknown enum values degrade to
 * `null` via the mapper instead of failing the whole catalogue. Required
 * fields are strict — an entry without `id` or `name_en` is rejected with a
 * precise error path.
 */

const repdbImagesSchema = z.object({
  flat: z
    .object({
      start: z.string().optional(),
      peak: z.string().optional(),
    })
    .optional(),
});

export const repdbExerciseSchema = z.object({
  id: z.string().min(1).max(160),
  name_en: z.string().min(1).max(160),
  description_en: z.string().max(4000).optional(),
  category: z.string().min(1).max(40),
  force_type: z.string().max(40).optional(),
  mechanic: z.string().max(40).optional(),
  difficulty: z.string().max(40).optional(),
  equipment: z.string().max(60).optional(),
  body_part: z.string().max(60).optional(),
  primary_muscles: z.array(z.string().max(60)).max(12).optional(),
  secondary_muscles: z.array(z.string().max(60)).max(12).optional(),
  goals: z.array(z.string().max(40)).max(10).optional(),
  tags: z.array(z.string().max(40)).max(15).optional(),
  is_unilateral: z.boolean().optional(),
  is_bodyweight: z.boolean().optional(),
  instructions_en: z.array(z.string().min(1).max(1000)).max(30).optional(),
  images: repdbImagesSchema.optional(),
});

export const repdbDatasetEnvelopeSchema = z.object({
  name: z.string().min(1),
  homepage: z.string().min(1),
  license: z.string().min(1),
  schema_version: z.number().int().nonnegative(),
  count: z.number().int().nonnegative(),
  note: z.string().optional(),
  exercises: z.array(repdbExerciseSchema),
});

export function parseRepdbEnvelope(raw: unknown): RepdbDatasetEnvelope {
  return repdbDatasetEnvelopeSchema.parse(raw) satisfies RepdbDatasetEnvelope;
}

export function parseRepdbExercise(raw: unknown): RepdbExercise {
  return repdbExerciseSchema.parse(raw) satisfies RepdbExercise;
}
