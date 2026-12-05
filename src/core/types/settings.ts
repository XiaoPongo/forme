import type { ISODateTime } from "./common";

/**
 * Application-level settings are stored as key/value rows in the `appSettings`
 * table (see `core/validation/settings.ts` for the per-key Zod schemas).
 *
 * Theme preference is deliberately NOT stored here: it lives in localStorage
 * because it must be applied before first paint to avoid a flash of the wrong
 * theme, and IndexedDB is not available that early. All durable user data is
 * persisted in IndexedDB.
 */

/** Keys written by the application. Keep this closed: new keys are added explicitly. */
export const SETTINGS_KEYS = {
  /** Id of the profile the app currently operates on (null before onboarding). */
  currentProfileId: "profile.currentProfileId",
  /** ISO timestamp of successful onboarding completion (null until then). */
  onboardingCompletedAt: "onboarding.completedAt",
  /** Metadata about the imported exercise catalogue (null before first import). */
  exerciseCatalogueMeta: "exerciseCatalogue.meta",
  /** Daily hydration goal in millilitres (null = not set; UI suggests 2000). */
  hydrationDailyTargetMl: "hydration.dailyTargetMl",
  /** Persisted live state of an in-progress workout (null = none active). */
  activeWorkoutState: "workout.activeSessionState",
  /** Programme schedule pointer (null = no active programme schedule). */
  scheduleState: "workout.scheduleState",
  /** Local notification preferences (null = feature untouched / all off). */
  notificationConfig: "notifications.config",
  /** Recently-fired notification keys (dedupe window; pruned by the writer). */
  notificationFired: "notifications.fired",
  /** Week-start day for analytics buckets (0=Sunday, 1=Monday). Default 1. */
  weekStartDay: "app.weekStartDay",
  /** Optional rest-timer cues (sound / vibration). Default: both off. */
  restCues: "workout.restCues",
} as const;

export interface RestCues {
  /** Short beep when the rest timer ends (Web Audio; requires prior user gesture). */
  sound: boolean;
  /** Short vibration when the rest timer ends (navigator.vibrate; Android mostly). */
  vibration: boolean;
}

/**
 * Local notification configuration (Phase 4, Stage 5). Local-only scheduling
 * through the Notification API while the app runs — there is NO push server,
 * so reminders fire when a FORME tab is open. Documented honestly in the UI.
 */
export interface NotificationConfig {
  /** Master switch — all reminder types are off when false. */
  enabled: boolean;
  workoutReminder: { enabled: boolean; /** HH:mm local time. */ time: string };
  recoveryReminder: { enabled: boolean; time: string };
  hydrationReminder: {
    enabled: boolean;
    /** Waking window HH:mm. */
    from: string;
    to: string;
    intervalMinutes: number;
  };
  quietHours: { enabled: boolean; from: string; to: string };
}

/** Key of the last fired reminder → ISO timestamp (dedupe + pruning). */
export type NotificationFiredRecord = Record<string, string>;

/**
 * Live state of an in-progress workout — persisted frequently so an accidental
 * refresh, browser close or interruption never erases a session. The rest
 * timer is stored as an ABSOLUTE wall-clock end timestamp: remaining time is
 * always computed from `Date.now()`, so backgrounding and throttling cannot
 * corrupt it (no interval-only counting).
 */
export interface ActiveWorkoutState {
  sessionId: string;
  /** Index into the session's exercise list. */
  currentExerciseIndex: number;
  currentSetIndex: number;
  /** Absolute end timestamp of the running rest timer (null = not running). */
  restEndsAt: ISODateTime | null;
  restDurationSeconds: number | null;
  /** Accumulated active time (ms) excluding completed pauses — for summaries. */
  elapsedBeforePauseMs: number;
  /** Start of the current uninterrupted stretch (null while paused). */
  lastResumeAt: ISODateTime | null;
  updatedAt: ISODateTime;
}

/** Programme schedule pointer — never rewrites history, only future planning. */
export interface ScheduleState {
  planId: string;
  /** Index of the NEXT scheduled day in the plan's repeating day list. */
  nextDayIndex: number;
  /** Day indexes explicitly skipped by the user (missed days are NOT stacked). */
  skippedDayIndexes: number[];
  updatedAt: ISODateTime;
}

export type SettingsKey = (typeof SETTINGS_KEYS)[keyof typeof SETTINGS_KEYS];

export interface ExerciseCatalogueMeta {
  source: string;
  /** Dataset `schema_version` at import time. */
  schemaVersion: number;
  /** Number of exercises stored after the import. */
  exerciseCount: number;
  importedAt: ISODateTime;
}

export type SettingsValueOf<K extends SettingsKey> = K extends typeof SETTINGS_KEYS.currentProfileId
  ? string | null
  : K extends typeof SETTINGS_KEYS.onboardingCompletedAt
    ? ISODateTime | null
    : K extends typeof SETTINGS_KEYS.exerciseCatalogueMeta
      ? ExerciseCatalogueMeta | null
      : K extends typeof SETTINGS_KEYS.hydrationDailyTargetMl
        ? number | null
        : K extends typeof SETTINGS_KEYS.activeWorkoutState
          ? ActiveWorkoutState | null
          : K extends typeof SETTINGS_KEYS.scheduleState
            ? ScheduleState | null
            : K extends typeof SETTINGS_KEYS.notificationConfig
              ? NotificationConfig | null
              : K extends typeof SETTINGS_KEYS.notificationFired
                ? NotificationFiredRecord | null
                : K extends typeof SETTINGS_KEYS.weekStartDay
                  ? 0 | 1 | null
                  : K extends typeof SETTINGS_KEYS.restCues
                    ? RestCues | null
                    : never;

/** Row shape in the `appSettings` table. */
export interface AppSettingRecord {
  key: string;
  value: unknown;
  updatedAt: ISODateTime;
}
