import type { FormeRepositories } from "@/lib/repositories";
import { generateProgramme } from "./planner";
import type { EngineInput, ProgrammePlan } from "./types";
import type { CreateProgrammeInput } from "@/lib/repositories/programme.repo";
import { warmupGuidanceFor, cooldownGuidanceFor } from "./planner";
import { nowIso } from "@/core/domain/record";
import { SETTINGS_KEYS } from "@/core/types/settings";

/**
 * Programme generation service (Phase 2C) — connects the pure planner to the
 * repositories. Loads profile, catalogue, history and recovery, runs the
 * deterministic engine, persists a NEW programme version (previous version is
 * archived with its reason recorded), and resets the schedule pointer.
 *
 * Recovery adaptation is applied per-session at start time (see
 * apply-recovery.ts), not baked into the template — the template describes
 * the plan; the day-of state decides the adjustments.
 */

export interface GenerateOptions {
  supersededPlanId?: string | null;
  changeReason: string;
  /** Stable seed; defaults to the change reason + date (varies per regeneration). */
  seed?: string;
  startDate?: string;
}

export interface GeneratedProgramme {
  planId: string;
  programme: ProgrammePlan;
}

export async function generateAndActivateProgramme(
  repos: FormeRepositories,
  profileId: string,
  options: GenerateOptions,
): Promise<GeneratedProgramme> {
  const training = await repos.training.get(profileId);
  if (!training) {
    throw new Error("No training profile found — complete onboarding first.");
  }
  const catalogue = await repos.exercises.list();
  const recentSessions = await repos.workouts.listCompletedSessionGraphs(profileId, 30);
  const recoveryEntries = await repos.wellbeing.listRecoveryEntries(profileId, 1);
  const latestRecovery = recoveryEntries[0] ?? null;
  const lastSleep = await repos.wellbeing.getLatestSleepEntry(profileId);

  const input: EngineInput = {
    profileId,
    training,
    catalogue,
    recentSessions,
    recovery: { latestRecovery, lastSleep },
    startDate: options.startDate ?? new Date().toISOString().slice(0, 10),
    seed: options.seed ?? `${options.changeReason}:${options.startDate ?? ""}`,
    changeReason: options.changeReason,
    supersededPlanId: options.supersededPlanId ?? null,
  };

  const plan = generateProgramme(input);

  const days: CreateProgrammeInput["days"] = plan.days.map((day, index) => ({
    dayIndex: day.dayIndex,
    name: day.name,
    focus: day.focus,
    prescriptions: plan.prescriptions[index] ?? [],
    estimatedMinutes: day.estimatedMinutes,
    patternFocus: day.slots.map((s) => s.pattern),
  }));

  const created = await repos.programmes.createVersion({
    profileId,
    name: planTitle(plan, training.primaryGoal),
    description: plan.splitExplanation,
    days,
    changeReason: options.changeReason,
    supersededPlanId: options.supersededPlanId ?? null,
    startDate: input.startDate,
  });

  // Reset the schedule pointer to the fresh plan.
  await repos.settings.set(SETTING_KEY_SCHEDULE, {
    planId: created.plan.id,
    nextDayIndex: 0,
    skippedDayIndexes: [],
    updatedAt: nowIso(),
  });

  return { planId: created.plan.id, programme: plan };
}

function planTitle(plan: ProgrammePlan, goal: string): string {
  const splitLabel = plan.split.replace(/_/g, " ");
  return `${goal.replace(/_/g, " ")} · ${splitLabel}`;
}

export const SETTING_KEY_SCHEDULE = SETTINGS_KEYS.scheduleState;
export { warmupGuidanceFor, cooldownGuidanceFor };
