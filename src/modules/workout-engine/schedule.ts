import type { ScheduleState } from "@/core/types/settings";
import type { FormeRepositories } from "@/lib/repositories";
import type { ProgrammeWithDays } from "@/lib/repositories/programme.repo";
import { nowIso } from "@/core/domain/record";
import { SETTINGS_KEYS } from "@/core/types/settings";

/**
 * Adaptive scheduling (Phase 3).
 *
 * Pointer model over the programme's repeating day list:
 * - Completing a session advances the pointer by exactly one day-slot.
 * - Skipping advances the pointer WITHOUT stacking missed work onto later
 *   days (missed sessions never pile up indefinitely).
 * - Consecutive misses suggest a lighter re-entry session (rule below) while
 *   preserving the programme structure.
 */

export interface NextSessionInfo {
  dayIndex: number;
  adjusted: boolean;
  reason: string | null;
  /** Consecutive skipped days before this pointer position. */
  consecutiveSkips: number;
}

export async function getScheduleState(
  repos: Pick<FormeRepositories, "settings">,
): Promise<ScheduleState | null> {
  return repos.settings.get(SETTINGS_KEYS.scheduleState);
}

export async function advancePointer(
  repos: Pick<FormeRepositories, "settings">,
  current: ScheduleState,
  dayCount: number,
  skippedDayIndexes: number[] = [],
): Promise<ScheduleState> {
  const next = ((current.nextDayIndex + 1) % dayCount + dayCount) % dayCount;
  const state: ScheduleState = {
    ...current,
    nextDayIndex: next,
    skippedDayIndexes: [...new Set([...current.skippedDayIndexes, ...skippedDayIndexes])],
    updatedAt: nowIso(),
  };
  await writeSchedule(repos, state);
  return state;
}

export async function writeSchedule(
  repos: Pick<FormeRepositories, "settings">,
  state: ScheduleState,
): Promise<void> {
  await repos.settings.set(SETTINGS_KEYS.scheduleState, state);
}

/**
 * Compute the next session for the active programme from the schedule pointer
 * and the history of what actually happened — with plain-language adjustments.
 */
export function computeNextSession(
  programme: ProgrammeWithDays,
  state: ScheduleState,
  recentCompletions: Array<{ dayId: string | null; startedAt: string }>,
): NextSessionInfo {
  const dayCount = programme.days.length;
  if (dayCount === 0) {
    return { dayIndex: 0, adjusted: false, reason: null, consecutiveSkips: 0 };
  }

  // If the last completed session was from THIS plan, the pointer follows it.
  const lastForPlan = recentCompletions.find((c) =>
    programme.days.some((d) => d.day.id === c.dayId),
  );
  if (lastForPlan?.dayId) {
    const completedIndex = programme.days.findIndex((d) => d.day.id === lastForPlan.dayId);
    if (completedIndex >= 0) {
      const next = (completedIndex + 1) % dayCount;
      return {
        dayIndex: next,
        adjusted: next !== state.nextDayIndex,
        reason:
          next !== state.nextDayIndex
            ? "Pointer aligned to your most recent completed session."
            : null,
        consecutiveSkips: 0,
      };
    }
  }

  // Skip handling: while the pointer sits on a skipped day, move forward.
  const skips = new Set(state.skippedDayIndexes);
  let pointer = state.nextDayIndex % dayCount;
  let consecutiveSkips = 0;
  while (skips.has(pointer) && consecutiveSkips < dayCount) {
    pointer = (pointer + 1) % dayCount;
    consecutiveSkips += 1;
  }

  const reason =
    consecutiveSkips > 0
      ? `You skipped ${consecutiveSkips} session${consecutiveSkips === 1 ? "" : "s"} — the plan moves forward without doubling up. Missed work is not stacked.`
      : null;
  return { dayIndex: pointer, adjusted: consecutiveSkips > 0, reason, consecutiveSkips };
}

/**
 * Re-entry rule: after 2+ consecutive missed/skipped sessions, suggest a
 * lighter first session back. Conservative, explainable, never punitive.
 */
export function reentryAdvice(consecutiveMisses: number): string | null {
  if (consecutiveMisses >= 2) {
    return "It has been a while since your last session — the first one back is trimmed automatically. Take it one notch easier and it counts as a full session.";
  }
  return null;
}
