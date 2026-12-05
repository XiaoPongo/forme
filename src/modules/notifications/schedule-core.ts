import type { NotificationConfig } from "@/core/types/settings";

/**
 * Local notification scheduling core (Phase 4, Stage 5) — pure functions,
 * unit-tested. The application has NO push server: reminders fire only while
 * a FORME tab is open, through the Notification API. All times are local
 * wall-clock "HH:mm"; keys embed the local date so a timezone change can
 * never double-fire the same reminder.
 *
 * Design constraints enforced here:
 * - Explicit user configuration only (this module never invents reminders).
 * - Quiet hours shift a due reminder to the END of the quiet window instead
 *   of suppressing it silently.
 * - Dedupe keys make every reminder fire at most once per local slot.
 * - Nothing fires when data is missing (e.g. no preferred training days).
 */

export interface ReminderCandidate {
  /** Stable dedupe key, e.g. `workout:2026-11-26:18:00`. */
  key: string;
  title: string;
  body: string;
}

export interface ScheduleContext {
  now: Date;
  /** Local date string of `now` (YYYY-MM-DD, device timezone). */
  localDate: string;
  /** Minutes since local midnight for `now` (0–1439). */
  localMinutes: number;
  /** Training-profile preferred weekdays (0=Sunday…6=Saturday; empty = none). */
  preferredDays: number[];
  /** A workout session was completed today — suppresses the workout reminder. */
  completedWorkoutToday: boolean;
  /** Recovery check-in already logged today. */
  recoveryLoggedToday: boolean;
  /** Hydration logged so far today (ml) and the daily target (ml). */
  hydrationTodayMl: number | null;
  hydrationTargetMl: number | null;
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((n) => Number.parseInt(n, 10));
  return (h || 0) * 60 + (m || 0);
}

/** True when `minutes` falls inside the quiet window (handles overnight wrap). */
export function inQuietHours(minutes: number, config: NotificationConfig): number | null {
  if (!config.quietHours.enabled) return null;
  const from = minutesOf(config.quietHours.from);
  const to = minutesOf(config.quietHours.to);
  const inside = from <= to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
  if (!inside) return null;
  return to; // shift to the END of the quiet window
}

/**
 * All reminders DUE at `ctx.now` that have not fired yet for their key.
 * Pure — the caller persists fired keys after actually showing them.
 */
export function computeDueReminders(
  config: NotificationConfig,
  ctx: ScheduleContext,
  firedKeys: Set<string>,
): ReminderCandidate[] {
  if (!config.enabled) return [];
  const due: ReminderCandidate[] = [];

  // --- Workout reminder (preferred training days only) ---
  if (config.workoutReminder.enabled && ctx.preferredDays.length > 0) {
    const weekday = ctx.now.getDay();
    if (ctx.preferredDays.includes(weekday) && !ctx.completedWorkoutToday) {
      let at = minutesOf(config.workoutReminder.time);
      const shifted = inQuietHours(at, config);
      const shiftedOff = shifted !== null && shifted !== at;
      at = shifted ?? at;
      // A reminder is due from its scheduled minute until the end of the day
      // (the daemon runs while the tab is open; later catch-up is deliberate).
      if (ctx.localMinutes >= at && !firedKeys.has(`workout:${ctx.localDate}:${config.workoutReminder.time}`)) {
        due.push({
          key: `workout:${ctx.localDate}:${config.workoutReminder.time}`,
          title: "Training reminder",
          body: shiftedOff
            ? "Scheduled training was moved out of your quiet hours — a session is planned for today."
            : "A training session is planned for today. Your programme picks up where you left off.",
        });
      }
    }
  }

  // --- Recovery check-in reminder (daily) ---
  if (config.recoveryReminder.enabled && !ctx.recoveryLoggedToday) {
    let at = minutesOf(config.recoveryReminder.time);
    const shifted = inQuietHours(at, config);
    at = shifted ?? at;
    if (ctx.localMinutes >= at && !firedKeys.has(`recovery:${ctx.localDate}:${config.recoveryReminder.time}`)) {
      due.push({
        key: `recovery:${ctx.localDate}:${config.recoveryReminder.time}`,
        title: "Recovery check-in",
        body: "A minute for your recovery check-in (soreness, fatigue, motivation) keeps the coach honest.",
      });
    }
  }

  // --- Hydration reminders (waking window, interval buckets) ---
  if (config.hydrationReminder.enabled) {
    const from = minutesOf(config.hydrationReminder.from);
    const to = minutesOf(config.hydrationReminder.to);
    const interval = Math.max(30, config.hydrationReminder.intervalMinutes);
    const targetMet =
      ctx.hydrationTargetMl !== null &&
      ctx.hydrationTodayMl !== null &&
      ctx.hydrationTodayMl >= ctx.hydrationTargetMl;
    if (!targetMet && ctx.localMinutes >= from && ctx.localMinutes < to) {
      const bucket = Math.floor((ctx.localMinutes - from) / interval) * interval + from;
      const key = `hydration:${ctx.localDate}:${bucket}`;
      if (!firedKeys.has(key)) {
        due.push({
          key,
          title: "Hydration",
          body: "A quick glass of water adds up — log it on the Activity page.",
        });
      }
    }
  }

  return due;
}

/** Prune the fired-keys record to the most recent `max` entries. */
export function pruneFiredKeys(
  fired: Record<string, string>,
  max = 200,
): Record<string, string> {
  const entries = Object.entries(fired).sort((a, b) => a[1].localeCompare(b[1]));
  return Object.fromEntries(entries.slice(-max));
}
