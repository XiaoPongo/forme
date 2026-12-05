import { describe, expect, it } from "vitest";
import {
  computeDueReminders,
  inQuietHours,
  minutesOf,
  pruneFiredKeys,
} from "@/modules/notifications/schedule-core";
import type { NotificationConfig } from "@/core/types/settings";

const BASE_CONFIG: NotificationConfig = {
  enabled: true,
  workoutReminder: { enabled: true, time: "18:00" },
  recoveryReminder: { enabled: true, time: "20:30" },
  hydrationReminder: { enabled: false, from: "09:00", to: "21:00", intervalMinutes: 120 },
  quietHours: { enabled: true, from: "22:00", to: "07:00" },
};

function ctx(partial: {
  weekday: number; // 0=Sunday…6=Saturday
  minutes: number;
  completed?: boolean;
  recoveryLogged?: boolean;
  preferredDays?: number[];
}) {
  // 2026-11-22 was a Sunday; construct the matching date.
  const base = new Date(2026, 10, 22); // local Sunday
  base.setDate(base.getDate() + partial.weekday);
  const localDate = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`;
  return {
    now: base,
    localDate,
    localMinutes: partial.minutes,
    preferredDays: partial.preferredDays ?? [1, 3, 5], // Mon/Wed/Fri
    completedWorkoutToday: partial.completed ?? false,
    recoveryLoggedToday: partial.recoveryLogged ?? false,
    hydrationTodayMl: null,
    hydrationTargetMl: null,
  };
}

describe("notification scheduling core", () => {
  it("never fires anything while disabled", () => {
    const off = { ...BASE_CONFIG, enabled: false };
    expect(computeDueReminders(off, ctx({ weekday: 1, minutes: 1100 }), new Set())).toEqual([]);
  });

  it("fires the workout reminder on preferred days after the scheduled time", () => {
    const due = computeDueReminders(BASE_CONFIG, ctx({ weekday: 1, minutes: 18 * 60 }), new Set());
    expect(due.map((d) => d.key)).toEqual(["workout:2026-11-23:18:00"]);
  });

  it("stays quiet before the scheduled time", () => {
    expect(computeDueReminders(BASE_CONFIG, ctx({ weekday: 1, minutes: 17 * 60 }), new Set())).toEqual([]);
  });

  it("never fires on non-preferred days — even though a reminder is configured", () => {
    // Tuesday 20:40: past the recovery time, not a preferred training day.
    const due = computeDueReminders(BASE_CONFIG, ctx({ weekday: 2, minutes: 20 * 60 + 40 }), new Set());
    expect(due.map((d) => d.key)).toEqual(["recovery:2026-11-24:20:30"]);
  });

  it("does not fire a workout reminder when a workout was already completed today", () => {
    const due = computeDueReminders(BASE_CONFIG, ctx({ weekday: 1, minutes: 1100, completed: true }), new Set());
    expect(due.filter((d) => d.key.startsWith("workout"))).toEqual([]);
  });

  it("suppresses already-fired keys (no duplicate notifications)", () => {
    const fired = new Set(["workout:2026-11-23:18:00", "recovery:2026-11-23:20:30"]);
    expect(computeDueReminders(BASE_CONFIG, ctx({ weekday: 1, minutes: 1300 }), fired)).toEqual([]);
  });

  it("shifts reminders due inside quiet hours to the end of the quiet window", () => {
    // 23:30 is inside quiet hours 22:00–07:00 → the recovery reminder is still
    // due that evening (catch-up while the tab is open), alongside the
    // workout reminder whose scheduled time already passed.
    const due = computeDueReminders(
      { ...BASE_CONFIG, recoveryReminder: { enabled: true, time: "23:30" } },
      ctx({ weekday: 1, minutes: 23 * 60 + 30 }),
      new Set(),
    );
    expect(due.map((d) => d.key)).toEqual(["workout:2026-11-23:18:00", "recovery:2026-11-23:23:30"]);
  });

  it("hydration reminders fire per interval bucket and stop once the target is met", () => {
    const withHydration = {
      ...BASE_CONFIG,
      hydrationReminder: { enabled: true, from: "09:00", to: "12:00", intervalMinutes: 120 },
    };
    const morning = computeDueReminders(
      withHydration,
      { ...ctx({ weekday: 1, minutes: 9 * 60 + 30 }), hydrationTodayMl: 0, hydrationTargetMl: 2000 },
      new Set(),
    );
    expect(morning.map((d) => d.key)).toEqual(["hydration:2026-11-23:540"]);
    const met = computeDueReminders(
      withHydration,
      { ...ctx({ weekday: 1, minutes: 9 * 60 + 30 }), hydrationTodayMl: 2100, hydrationTargetMl: 2000 },
      new Set(),
    );
    expect(met).toEqual([]);
  });

  it("quiet hours detection handles the overnight window", () => {
    expect(inQuietHours(23 * 60, BASE_CONFIG)).toBe(7 * 60);
    expect(inQuietHours(6 * 60, BASE_CONFIG)).toBe(7 * 60);
    expect(inQuietHours(12 * 60, BASE_CONFIG)).toBeNull();
  });

  it("minutesOf parses HH:mm", () => {
    expect(minutesOf("18:00")).toBe(1080);
    expect(minutesOf("07:15")).toBe(435);
  });

  it("pruneFiredKeys keeps only the newest entries", () => {
    const fired = Object.fromEntries(
      Array.from({ length: 250 }, (_, i) => [`k${i}`, new Date(2026, 0, 1, 0, i).toISOString()]),
    );
    const pruned = pruneFiredKeys(fired, 200);
    expect(Object.keys(pruned)).toHaveLength(200);
    expect(pruned["k0"]).toBeUndefined();
    expect(pruned["k249"]).toBeDefined();
  });
});
