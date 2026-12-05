import { z } from "zod";
import type { BodyFatMethod } from "@/core/types/measurement";
import { localDateSchema, optionalNullableString, utcOffsetMinutesSchema } from "./primitives";

export const weightEntryInputSchema = z.object({
  profileId: z.string().min(1),
  localDate: localDateSchema,
  /** Canonical kilograms; plausible adult range. */
  weightKg: z.number().min(25).max(500),
  utcOffsetMinutes: utcOffsetMinutesSchema,
  source: z.enum(["manual", "import"]).default("manual"),
  note: optionalNullableString(300),
});

export type WeightEntryInput = z.infer<typeof weightEntryInputSchema>;

export const bodyMeasurementInputSchema = z.object({
  profileId: z.string().min(1),
  localDate: localDateSchema,
  /** Site slug, e.g. `chest`, `waist`, `upper_arm_left`. */
  site: z.string().trim().min(1).max(40).regex(/^[a-z0-9_]+$/, {
    message: "Site must be a lowercase snake_case slug",
  }),
  valueCm: z.number().min(10).max(300),
  utcOffsetMinutes: utcOffsetMinutesSchema,
  note: optionalNullableString(300),
});

export type BodyMeasurementInput = z.infer<typeof bodyMeasurementInputSchema>;

export const bodyFatInputSchema = z.object({
  profileId: z.string().min(1),
  localDate: localDateSchema,
  method: z.enum(["caliper", "bia", "dexa", "other"]) satisfies z.ZodType<BodyFatMethod>,
  bodyFatPercent: z.number().min(1).max(80),
  utcOffsetMinutes: utcOffsetMinutesSchema,
  note: optionalNullableString(300),
});

export type BodyFatInput = z.infer<typeof bodyFatInputSchema>;

/** Model accepted by MeasurementRepository.addWeightEntry — `source` defaults to "manual". */
export type WeightEntryInputModel = z.input<typeof weightEntryInputSchema>;
