import type { RecoveryDecision } from "./types";
import type { RecoveryEntryRecord, SleepEntryRecord } from "@/core/types/wellbeing";

/**
 * Recovery evaluator (Phase 2C) — deliberately CONSERVATIVE.
 *
 * Rules (all plain-language, all explainable, none medical):
 * - One bad night is NEVER enough to force rest or automatically reduce load;
 *   it only caps progression recommendations for the day (no load increase
 *   suggested while the user is short on sleep).
 * - A "lighter" session needs BOTH high soreness AND high fatigue (≥4/5).
 * - "Rest" is only a SUGGESTION and requires several consecutive training
 *   days plus a high-fatigue/soreness signal. The user always decides.
 * - No opaque readiness score — decisions come with reasons.
 */

export interface RecoveryContext {
  latestRecovery: RecoveryEntryRecord | null;
  lastSleep: SleepEntryRecord | null;
  /** Consecutive training days (from the history analyser). */
  consistencyStreak: number;
  /** Whether the upcoming session targets recently-loaded patterns. */
  upcomingDayPatterns: string[];
  recentPatternLoad: Record<string, number>;
}

export function evaluateRecovery(ctx: RecoveryContext): RecoveryDecision {
  const reasons: string[] = [];
  const base: RecoveryDecision = { kind: "keep", reasons, reduceSetsBy: 0, addRir: 0 };

  const { latestRecovery, lastSleep } = ctx;

  // Sleep: cap progression only — single night, no forced reduction.
  if (lastSleep) {
    if (lastSleep.durationMinutes < 330) {
      reasons.push(
        `You logged ${Math.round(lastSleep.durationMinutes / 60 * 10) / 10} h of sleep — short sleep. No load increases are recommended today; hold your current weights.`,
      );
      return { ...base, kind: "reduce_intensity", addRir: 1, reasons };
    }
    if (lastSleep.quality !== null && lastSleep.quality <= 2) {
      reasons.push(
        "You rated last night's sleep poorly. Keep effort controlled today (leave 1–2 reps in reserve); one rough night alone does not change your plan.",
      );
      return { ...base, kind: "reduce_intensity", addRir: 1, reasons };
    }
  }

  // Lighter session: both signals high.
  if (latestRecovery) {
    const soreness = latestRecovery.soreness;
    const fatigue = latestRecovery.fatigue;
    if (soreness !== null && soreness >= 4 && fatigue !== null && fatigue >= 4) {
      reasons.push(
        "You reported high soreness AND high fatigue today — the session is trimmed: one fewer set per exercise and the hardest pattern swapped for a lighter option. Nothing is deleted from your plan.",
      );
      return { ...base, kind: "lighter", reduceSetsBy: 1, reasons };
    }
  }

  // Repeated high-load days on the same patterns → suggest a break.
  const heavyOverlap = ctx.upcomingDayPatterns.filter(
    (p) => (ctx.recentPatternLoad[p] ?? 0) >= 3,
  );
  if (ctx.consistencyStreak >= 3 && heavyOverlap.length >= 2) {
    reasons.push(
      "You have trained several days in a row and today repeats recently-loaded patterns. Consider a rest day — your call; the session is ready if you want it.",
    );
    return { ...base, kind: "rest", reasons };
  }

  if (reasons.length === 0) {
    reasons.push("No recovery concerns from your recent check-ins — keep the planned session.");
  }
  return base;
}

/** Plain-language recovery summary for the home screen (no invented score). */
export function describeRecoveryState(
  latestRecovery: RecoveryEntryRecord | null,
  lastSleep: SleepEntryRecord | null,
): string {
  const parts: string[] = [];
  if (lastSleep) {
    parts.push(
      `last sleep ${Math.round((lastSleep.durationMinutes / 60) * 10) / 10} h` +
        (lastSleep.quality ? ` (rated ${lastSleep.quality}/5)` : ""),
    );
  }
  if (latestRecovery?.soreness !== null && latestRecovery?.soreness !== undefined) {
    parts.push(`soreness ${latestRecovery.soreness}/5`);
  }
  if (latestRecovery?.fatigue !== null && latestRecovery?.fatigue !== undefined) {
    parts.push(`fatigue ${latestRecovery.fatigue}/5`);
  }
  return parts.length > 0 ? parts.join(" · ") : "No check-ins logged yet — the plan runs as written.";
}
