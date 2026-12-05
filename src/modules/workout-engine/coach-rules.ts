import type { RecoveryEntryRecord } from "@/core/types/wellbeing";

/**
 * Coach rules (Phase 4, Stage 3) — pure, deterministic, conservative.
 *
 * Principles enforced here:
 * - Every rule states what was observed, why it matters, what is recommended,
 *   and what data supports it (payload.message / payload.reason).
 * - Nothing rewrites a programme; suggestions are always explicit user actions.
 * - Single poor recovery entries produce, at most, a low-severity descriptive
 *   tip — never a programme adjustment or a diagnosis.
 * - Rules stay quiet when data is insufficient (minimum-history gates below).
 */

export interface CoachRuleResult {
  kind: string;
  severity: "tip" | "info";
  message: string;
  reason: string;
  payload: Record<string, unknown>;
}

/** Minimum completed weeks before volume/coverage/deload rules may speak. */
const MIN_WEEKS = 3;

/**
 * Weekly volume trend. Requires ≥3 active weeks; compares the most recent
 * week with the mean of the previous ones and only speaks on a ≥30% swing —
 * small fluctuations are noise, not trends.
 */
export function volumeTrendObservation(weeklySets: number[]): CoachRuleResult | null {
  if (weeklySets.length < MIN_WEEKS) return null;
  const current = weeklySets[weeklySets.length - 1]!;
  const prior = weeklySets.slice(0, -1);
  const mean = prior.reduce((a, b) => a + b, 0) / prior.length;
  if (mean === 0) return null;
  const change = (current - mean) / mean;
  if (Math.abs(change) < 0.3) return null;
  const direction = change > 0 ? "above" : "below";
  return {
    kind: "volume.trend",
    severity: "info",
    message: `Your set count this week (${current}) is about ${Math.round(
      Math.abs(change) * 100,
    )}% ${direction} your recent average (${Math.round(mean)} sets/week). ${
      change > 0
        ? "Make sure recovery keeps up — sleep and the recovery check-in are the honest signals."
        : "That is fine — lower weeks happen, and your programme picks up where it left off."
    }`,
    reason: `Computed from completed sets per week over the last ${weeklySets.length} active weeks (needs ≥3 weeks; only ≥30% swings are reported).`,
    payload: { current, mean: Math.round(mean), changeRatio: Math.round(change * 100) / 100 },
  };
}

/**
 * Programme coverage gap: a movement pattern the active programme prescribes
 * has not been trained in the last 7 days while ≥2 sessions happened.
 * Observational only — one quiet week is common and not a problem.
 */
export function coverageObservation(
  programmePatterns: string[],
  patternsTrainedLast7Days: Set<string>,
  sessionsLast7Days: number,
): CoachRuleResult | null {
  if (sessionsLast7Days < 2) return null; // not enough training to judge coverage
  const missing = programmePatterns.filter((p) => !patternsTrainedLast7Days.has(p));
  if (missing.length === 0 || missing.length === programmePatterns.length) return null;
  return {
    kind: "coverage.gap",
    severity: "info",
    message: `Your recent sessions did not include ${missing.join(", ")}. That is normal some weeks — the next scheduled sessions rotate it back in, or you can add a movement on the workout preview.`,
    reason: `Coverage compares the movement patterns your active programme prescribes with the patterns present in completed sets over the last 7 days (only reported when ≥2 sessions were completed).`,
    payload: { missing, sessionsLast7Days },
  };
}

/**
 * Recovery observation — descriptive only. Requires a check-in from today or
 * yesterday and a high (≥4 of 5) self-reported soreness or fatigue rating.
 * A single high entry yields a "tip", never a schedule change, and the
 * message says exactly that.
 */
export function recoveryObservation(
  latest: RecoveryEntryRecord | null,
  nowMs: number,
): CoachRuleResult | null {
  if (!latest) return null;
  const entryMs = new Date(`${latest.localDate}T12:00:00Z`).getTime();
  const ageDays = (nowMs - entryMs) / 86_400_000;
  if (ageDays > 1.5) return null; // stale — do not comment on old check-ins
  const flags: string[] = [];
  if (latest.soreness !== null && latest.soreness >= 4) flags.push("soreness");
  if (latest.fatigue !== null && latest.fatigue >= 4) flags.push("fatigue");
  if (flags.length === 0) return null;
  return {
    kind: "recovery.observe",
    severity: "tip",
    message: `Your latest check-in reported high ${flags.join(" and ")}. Based on that single self-reported entry you might keep today's session lighter or take an extra rest day — your programme does not change automatically, and one entry is not a diagnosis.`,
    reason: `Self-reported check-in from ${latest.localDate} (${flags.map((f) => `${f} ≥4/5`).join(", ")}). Descriptive only — the app never infers your physical state beyond what you enter.`,
    payload: { soreness: latest.soreness, fatigue: latest.fatigue, localDate: latest.localDate },
  };
}

/**
 * Deload suggestion — only with sufficient evidence: ≥3 consecutive active
 * weeks whose sets all reached the top of their prescribed rep range, with a
 * non-decreasing weekly set count. Delivered as a consideration; the user
 * decides (regeneration is always an explicit action).
 */
export function deloadSuggestion(
  consecutiveTopWeeks: number,
  totalSessions: number,
): CoachRuleResult | null {
  if (consecutiveTopWeeks < 3 || totalSessions < 6) return null;
  return {
    kind: "deload.consider",
    severity: "tip",
    message: `You have hit the top of your prescribed rep ranges in ${consecutiveTopWeeks} consecutive weeks across ${totalSessions} sessions. Some lifters schedule a lighter week after runs like this to consolidate. Nothing changes unless you choose: regenerating the programme is always an explicit action.`,
    reason: `Requires ≥3 consecutive weeks of all-sets-at-top-of-range AND ≥6 completed sessions in that window — a deliberately high bar so suggestions only appear with real, sustained evidence.`,
    payload: { consecutiveTopWeeks, totalSessions },
  };
}

/**
 * Schedule observation: the last 2 active weeks both completed fewer
 * sessions than the plan targets (but at least one). Informational, with a
 * pointer to the legitimate fix (adjust cadence) rather than guilt.
 */
export function scheduleObservation(
  lastTwoWeekSessions: number[],
  daysPerWeek: number,
): CoachRuleResult | null {
  if (lastTwoWeekSessions.length < 2) return null;
  const [prev, latest] = lastTwoWeekSessions.slice(-2) as [number, number];
  if (prev === 0 || latest === 0) return null; // zero weeks are covered by consistency.missed
  if (prev >= daysPerWeek || latest >= daysPerWeek) return null;
  return {
    kind: "schedule.observe",
    severity: "info",
    message: `The last two active weeks averaged ${Math.round(((prev + latest) / 2) * 10) / 10} sessions against a ${daysPerWeek}×/week plan. Two honest options: keep going as-is (1–2 weekly sessions still maintain strength) or adjust the plan's cadence to what fits right now.`,
    reason: `Completed-session counts for the two most recent active weeks vs the training profile's daysPerWeek — informational, with no automatic change.`,
    payload: { lastTwoWeeks: [prev, latest], daysPerWeek },
  };
}
