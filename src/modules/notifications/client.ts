import "client-only";
import type {
  NotificationConfig,
  NotificationFiredRecord,
} from "@/core/types/settings";
import { getClientRepos } from "@/lib/repositories/client";
import { currentLocalDay } from "@/core/domain/day";
import {
  computeDueReminders,
  pruneFiredKeys,
  type ScheduleContext,
} from "./schedule-core";

/**
 * Notification daemon (Phase 4, Stage 5) — LOCAL notifications only. There is
 * no push server: reminders are evaluated on a timer while a FORME tab is
 * open and delivered through the browser Notification API. Everything
 * degrades gracefully:
 * - unsupported browsers → the settings UI explains and the app stays usable;
 * - denied permission → nothing fires, the app stays usable;
 * - quiet hours shift reminders rather than dropping them;
 * - dedupe keys prevent duplicate notifications; timezone changes re-key by
 *   local date so a move never double-fires.
 */

export const DEFAULT_NOTIFICATION_CONFIG: NotificationConfig = {
  enabled: false,
  workoutReminder: { enabled: false, time: "18:00" },
  recoveryReminder: { enabled: false, time: "20:30" },
  hydrationReminder: { enabled: false, from: "09:00", to: "21:00", intervalMinutes: 120 },
  quietHours: { enabled: true, from: "22:00", to: "07:00" },
};

export function notificationSupport(): "supported" | "denied" | "granted" | "unavailable" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unavailable";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission === "granted") return "granted";
  return "supported"; // "default" — can still be requested
}

export async function requestNotificationPermission(): Promise<"granted" | "denied" | "unavailable"> {
  if (typeof window === "undefined" || !("Notification" in window)) return "unavailable";
  try {
    const result = await Notification.requestPermission();
    if (result === "granted") return "granted";
    return "denied";
  } catch {
    return "denied";
  }
}

function showNotification(title: string, body: string): void {
  try {
    new Notification(title, { body, tag: title, silent: false });
  } catch (err) {
    console.error("[forme] notification failed:", err);
  }
}

/** Load config + fired keys (with sane defaults for untouched installs). */
export async function loadNotificationState(): Promise<{
  config: NotificationConfig;
  fired: NotificationFiredRecord;
}> {
  const repos = await getClientRepos();
  const stored = await repos.settings.get(SETTINGS.notificationConfig);
  const firedRow = await repos.settings.get(SETTINGS.notificationFired);
  return {
    config: stored ?? DEFAULT_NOTIFICATION_CONFIG,
    fired: firedRow ?? {},
  };
}

async function persistFired(fired: NotificationFiredRecord): Promise<void> {
  const repos = await getClientRepos();
  await repos.settings.set(SETTINGS.notificationFired, pruneFiredKeys(fired));
}

const SETTINGS = {
  notificationConfig: "notifications.config",
  notificationFired: "notifications.fired",
} as const;

/**
 * One evaluation pass: compute what is due, show it, persist keys. Returns
 * the number of notifications actually shown. Never throws — a failed pass
 * must not break the app.
 */
export async function runNotificationPass(): Promise<number> {
  try {
    const { config, fired } = await loadNotificationState();
    if (!config.enabled) return 0;
    if (notificationSupport() !== "granted") return 0;

    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) return 0;

    const day = currentLocalDay(new Date());
    const now = new Date();
    const localMinutes = now.getHours() * 60 + now.getMinutes();

    const [training, completedToday, recoveryToday, hydrationTotal] = await Promise.all([
      repos.training.get(profileId),
      repos.workouts
        .listSessions(profileId, { status: "completed", limit: 10 })
        .then((rows) =>
          rows.some(
            (s) =>
              s.localDate === day.localDate &&
              new Date(s.startedAt).toDateString() === now.toDateString(),
          ),
        ),
      repos.wellbeing
        .listRecoveryEntries(profileId, 1)
        .then((rows) => rows[0]?.localDate === day.localDate),
      repos.wellbeing.totalHydrationForDay(profileId, day.localDate),
    ]);

    const ctx: ScheduleContext = {
      now,
      localDate: day.localDate,
      localMinutes,
      preferredDays: training?.preferredDays ?? [],
      completedWorkoutToday: completedToday,
      recoveryLoggedToday: recoveryToday,
      hydrationTodayMl: hydrationTotal,
      hydrationTargetMl:
        ((await repos.settings.get("hydration.dailyTargetMl" as never)) as number | null) ?? null,
    };

    const firedKeys = new Set(Object.keys(fired));
    const due = computeDueReminders(config, ctx, firedKeys);
    let shown = 0;
    for (const reminder of due) {
      showNotification(reminder.title, reminder.body);
      fired[reminder.key] = new Date().toISOString();
      shown += 1;
    }
    if (shown > 0) await persistFired(fired);
    return shown;
  } catch (err) {
    console.error("[forme] notification pass failed:", err);
    return 0;
  }
}
