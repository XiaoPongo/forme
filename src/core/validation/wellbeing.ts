import { z } from "zod";
import {
  isoDateTimeSchema,
  localDateSchema,
  optionalNullableString,
  rating1to5Schema,
  utcOffsetMinutesSchema,
} from "./primitives";

/**
 * Wellbeing record boundaries (Phase 3): recovery check-ins, sleep, hydration
 * and progress photos. Everything is local-only, never interpreted medically.
 */

export const recoveryEntryInputSchema = z.object({
  profileId: z.string().min(1),
  localDate: localDateSchema,
  utcOffsetMinutes: utcOffsetMinutesSchema,
  soreness: rating1to5Schema,
  fatigue: rating1to5Schema,
  motivation: rating1to5Schema,
  stress: rating1to5Schema,
  note: optionalNullableString(500),
});
export type RecoveryEntryInput = z.infer<typeof recoveryEntryInputSchema>;

export const sleepEntryInputSchema = z
  .object({
    profileId: z.string().min(1),
    startedAt: isoDateTimeSchema,
    endedAt: isoDateTimeSchema,
    /** The morning-after local date (log date shown in the UI). */
    localDate: localDateSchema,
    utcOffsetMinutes: utcOffsetMinutesSchema,
    quality: rating1to5Schema,
    note: optionalNullableString(500),
  })
  .refine((input) => new Date(input.endedAt).getTime() > new Date(input.startedAt).getTime(), {
    message: "Sleep end must be after start",
  })
  .refine(
    (input) => {
      const hours =
        (new Date(input.endedAt).getTime() - new Date(input.startedAt).getTime()) / 3_600_000;
      return hours <= 16;
    },
    { message: "Sleep longer than 16 hours is not plausible" },
  );
export type SleepEntryInput = z.infer<typeof sleepEntryInputSchema>;

export const hydrationEntryInputSchema = z.object({
  profileId: z.string().min(1),
  localDate: localDateSchema,
  utcOffsetMinutes: utcOffsetMinutesSchema,
  amountMl: z.number().int().min(10).max(2000),
  beverageType: optionalNullableString(40),
});
export type HydrationEntryInput = z.infer<typeof hydrationEntryInputSchema>;

/** Photos: the Blob itself is validated structurally in the repository. */
export const progressPhotoMetaSchema = z.object({
  profileId: z.string().min(1),
  localDate: localDateSchema,
  utcOffsetMinutes: utcOffsetMinutesSchema,
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  viewAngle: z.enum(["front", "side", "back", "other"]),
  note: optionalNullableString(300),
});
export type ProgressPhotoMetaInput = z.infer<typeof progressPhotoMetaSchema>;
