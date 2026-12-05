import { z } from "zod";
import { isoDateTimeSchema, optionalNullableString } from "./primitives";

/**
 * Personal-record boundaries (Phase 3). Records are derived from sessions by
 * the progression module — imports validate but the UI never hand-edits PRs.
 */

export const personalRecordInputSchema = z.object({
  profileId: z.string().min(1),
  exerciseId: z.string().min(1),
  type: z.enum(["oneRepMax", "weightForReps", "volume", "time", "distance"]),
  value: z.number().min(0.01).max(100000),
  unit: z.enum(["kg", "lb", "reps", "seconds", "meters"]),
  achievedAt: isoDateTimeSchema,
  workoutSessionId: z.string().min(1).nullable().optional(),
  note: optionalNullableString(300),
});
export type PersonalRecordInput = z.infer<typeof personalRecordInputSchema>;

export const coachInsightInputSchema = z.object({
  profileId: z.string().min(1),
  kind: z.string().min(1).max(60),
  severity: z.enum(["info", "tip", "warning"]),
  payload: z.record(z.string(), z.unknown()),
});
export type CoachInsightInput = z.infer<typeof coachInsightInputSchema>;
