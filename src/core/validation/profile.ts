import { z } from "zod";
import {
  localDateSchema,
  nonEmptyString,
  optionalNullableString,
} from "./primitives";

export const unitSystemSchema = z.enum(["metric", "imperial"]);

export const profileInputSchema = z.object({
  name: nonEmptyString(80),
  unitSystem: unitSystemSchema,
  sex: z.enum(["male", "female", "other"]).nullable().optional(),
  birthDate: localDateSchema.nullable().optional(),
  /** Centimetres; range covers roughly 80–260 cm. */
  heightCm: z.number().min(80).max(260).nullable().optional(),
  timezone: optionalNullableString(64),
});

export type ProfileInput = z.infer<typeof profileInputSchema>;

/** Partial update boundary — all fields optional, validated when present. */
export const profileUpdateSchema = profileInputSchema.partial();

export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;
