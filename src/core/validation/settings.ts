import { z } from "zod";
import { SETTINGS_KEYS, type SettingsKey } from "@/core/types/settings";
import { isoDateTimeSchema, uuidSchema } from "./primitives";

const exerciseCatalogueMetaSchema = z.object({
  source: z.string().min(1),
  schemaVersion: z.number().int().nonnegative(),
  exerciseCount: z.number().int().nonnegative(),
  importedAt: isoDateTimeSchema,
});

export const exerciseCatalogueMetaInputSchema = exerciseCatalogueMetaSchema;
export type ExerciseCatalogueMetaInput = z.infer<typeof exerciseCatalogueMetaInputSchema>;

/**
 * Per-key schemas for the `appSettings` table. The SettingsRepository rejects
 * any value that does not match its key's schema — corrupt or foreign values
 * are caught at the boundary instead of flowing into the UI.
 */
const activeWorkoutStateSchema = z.object({
  sessionId: z.string().min(1),
  currentExerciseIndex: z.number().int().min(0).max(50),
  currentSetIndex: z.number().int().min(0).max(50),
  restEndsAt: z.union([isoDateTimeSchema, z.null()]),
  restDurationSeconds: z.union([z.number().int().min(5).max(600), z.null()]),
  elapsedBeforePauseMs: z.number().int().min(0),
  lastResumeAt: z.union([isoDateTimeSchema, z.null()]),
  updatedAt: isoDateTimeSchema,
});

const scheduleStateSchema = z.object({
  planId: z.string().min(1),
  nextDayIndex: z.number().int().min(0).max(50),
  skippedDayIndexes: z.array(z.number().int().min(0).max(50)).max(30),
  updatedAt: isoDateTimeSchema,
});

const notificationConfigSchema = z.object({
  enabled: z.boolean(),
  workoutReminder: z.object({ enabled: z.boolean(), time: z.string().regex(/^\d{2}:\d{2}$/) }),
  recoveryReminder: z.object({ enabled: z.boolean(), time: z.string().regex(/^\d{2}:\d{2}$/) }),
  hydrationReminder: z.object({
    enabled: z.boolean(),
    from: z.string().regex(/^\d{2}:\d{2}$/),
    to: z.string().regex(/^\d{2}:\d{2}$/),
    intervalMinutes: z.number().int().min(30).max(360),
  }),
  quietHours: z.object({
    enabled: z.boolean(),
    from: z.string().regex(/^\d{2}:\d{2}$/),
    to: z.string().regex(/^\d{2}:\d{2}$/),
  }),
});

const notificationFiredSchema = z.record(z.string(), isoDateTimeSchema);

export const APP_SETTINGS_SCHEMAS = {
  [SETTINGS_KEYS.currentProfileId]: z.union([uuidSchema, z.null()]),
  [SETTINGS_KEYS.onboardingCompletedAt]: z.union([isoDateTimeSchema, z.null()]),
  [SETTINGS_KEYS.exerciseCatalogueMeta]: z.union([exerciseCatalogueMetaSchema, z.null()]),
  [SETTINGS_KEYS.hydrationDailyTargetMl]: z.union([
    z.number().int().min(500).max(10000),
    z.null(),
  ]),
  [SETTINGS_KEYS.activeWorkoutState]: z.union([activeWorkoutStateSchema, z.null()]),
  [SETTINGS_KEYS.scheduleState]: z.union([scheduleStateSchema, z.null()]),
  [SETTINGS_KEYS.notificationConfig]: z.union([notificationConfigSchema, z.null()]),
  [SETTINGS_KEYS.notificationFired]: z.union([notificationFiredSchema, z.null()]),
  [SETTINGS_KEYS.weekStartDay]: z.union([z.literal(0), z.literal(1), z.null()]),
  [SETTINGS_KEYS.restCues]: z.union([
    z.object({ sound: z.boolean(), vibration: z.boolean() }),
    z.null(),
  ]),
} as const satisfies Record<SettingsKey, z.ZodType>;

/** Returns the validating schema for a known settings key. */
export function schemaForSettingsKey(key: string): z.ZodType | undefined {
  return (APP_SETTINGS_SCHEMAS as Record<string, z.ZodType | undefined>)[key];
}
