import type { FormeRepositories } from "@/lib/repositories";
import { analyseHistory, parseRepTarget } from "./history-analyser";
import { SETTINGS_KEYS } from "@/core/types/settings";
import { nowIso } from "@/core/domain/record";
import { volumeByWeek, weekStartOf } from "@/modules/analytics/compute";
import {
  coverageObservation,
  deloadSuggestion,
  recoveryObservation,
  scheduleObservation,
  volumeTrendObservation,
  type CoachRuleResult,
} from "./coach-rules";

/**
 * Coach layer (Phase 3) — deterministic, explainable observations from the
 * user's OWN data. No medical claims, no scores, no motivation theatre. Every
 * insight records the rule that produced it (`kind`) and structured payload
 * the UI renders with its reason. Duplicate insights of the same kind are
 * suppressed for 24 hours.
 */

export async function refreshCoachInsights(
  repos: FormeRepositories,
  profileId: string,
): Promise<number> {
  const catalogue = await repos.exercises.list();
  const patternById = new Map<string, string | null>(catalogue.map((e) => [e.id, e.movementPattern]));
  const graphs = await repos.workouts.listCompletedSessionGraphs(profileId, 30);
  const history = analyseHistory(graphs, patternById);
  const existing = await repos.records.listInsights(profileId, 30);
  const dayMs = 86_400_000;
  let written = 0;

  const recentlyWritten = (kind: string): boolean =>
    existing.some(
      (i) => i.kind === kind && new Date(i.generatedAt).getTime() > Date.now() - dayMs,
    );

  // --- Rule: progression ready (top of range hit last session) ---
  for (const [exerciseId, summary] of history.byExercise) {
    if (summary.sessions.length === 0) continue;
    const last = summary.sessions[0]!;
    const prescription = await findPrescriptionForExercise(repos, exerciseId);
    if (!prescription?.targetReps) continue;
    const range = parseRepTarget(prescription.targetReps);
    if (!range) continue;
    const topHit = last.sets.filter((s) => s.reps !== null).every((s) => (s.reps ?? 0) >= range.max);
    if (topHit && !recentlyWritten("progression.ready")) {
      const name = catalogue.find((e) => e.id === exerciseId)?.name ?? exerciseId;
      await repos.records.addInsight({
        profileId,
        kind: "progression.ready",
        severity: "tip",
        payload: {
          exerciseId,
          exerciseName: name,
          message: `You completed all your prescribed sets of ${name} at the top of ${prescription.targetReps} last time. Consider increasing repetitions or load next session — the workout preview will carry the suggestion.`,
          reason: "All sets reached the top of the target rep range in the most recent session.",
        },
      });
      written += 1;
      break; // one actionable progression note at a time
    }
  }

  // --- Rule: missed sessions (no session for longer than the weekly cadence) ---
  const training = await repos.training.get(profileId);
  if (training) {
    const expectedGapDays = Math.max(2, Math.ceil(7 / training.daysPerWeek) + 2);
    const lastAt = history.lastSessionAt;
    if (lastAt && !recentlyWritten("consistency.missed")) {
      const gapDays = (Date.now() - new Date(lastAt).getTime()) / dayMs;
      if (gapDays > expectedGapDays) {
        await repos.records.addInsight({
          profileId,
          kind: "consistency.missed",
          severity: "info",
          payload: {
            message: `It has been ${Math.round(gapDays)} days since your last session. Your programme picks up where it left off — the next session is trimmed automatically and no missed work is stacked.`,
            reason: `No completed sessions in the expected ${expectedGapDays}-day cadence (${training.daysPerWeek}×/week).`,
            daysSinceLast: Math.round(gapDays),
          },
        });
        written += 1;
      }
    }
    if (!lastAt && !recentlyWritten("consistency.missed")) {
      // no sessions at all yet — nothing to say, stay quiet (no guilt).
    }
  }

  // --- Stage 4 rules: volume / coverage / recovery / deload / schedule ---
  const stage4 = await stage4Rules(repos, profileId, graphs, training, existing, recentlyWritten);
  written += stage4;

  return written;
}

/**
 * Stage 4 (Phase 4) coach rules. Each rule is conservative: it stays quiet
 * on thin data, describes instead of diagnoses, and never mutates the
 * programme. Returns the number of insights written.
 */
async function stage4Rules(
  repos: FormeRepositories,
  profileId: string,
  graphs: Awaited<ReturnType<FormeRepositories["workouts"]["listCompletedSessionGraphs"]>>,
  training: Awaited<ReturnType<FormeRepositories["training"]["get"]>>,
  existing: Awaited<ReturnType<FormeRepositories["records"]["listInsights"]>>,
  recentlyWritten: (kind: string) => boolean,
): Promise<number> {
  let written = 0;
  const write = async (rule: CoachRuleResult | null) => {
    if (!rule || recentlyWritten(rule.kind)) return;
    await repos.records.addInsight({
      profileId,
      kind: rule.kind,
      severity: rule.severity,
      payload: {
        message: rule.message,
        reason: rule.reason,
        ...rule.payload,
      },
    });
    written += 1;
  };

  const catalogue = await repos.exercises.list();
  const patternById = new Map<string, string | null>(catalogue.map((e) => [e.id, e.movementPattern]));

  // Weekly set counts (chronological) drive the volume + schedule rules.
  const buckets = volumeByWeek(graphs);
  const writeRule = async (rule: CoachRuleResult | null) => write(rule);

  await writeRule(volumeTrendObservation(buckets.map((b) => b.sets)));

  if (training) {
    // Schedule observation: two most recent active weeks vs cadence.
    await writeRule(scheduleObservation(buckets.slice(-2).map((b) => b.sessions), training.daysPerWeek));
  }

  // Coverage: patterns of the ACTIVE programme vs patterns trained last 7 days.
  const schedule = await repos.settings.get(SETTINGS_KEYS.scheduleState);
  if (schedule) {
    const programme = await repos.programmes.getProgramme(schedule.planId);
    if (programme) {
      const programmePatterns = new Set<string>();
      for (const day of programme.days) {
        for (const p of day.prescriptions) {
          const mp = patternById.get(p.exerciseId);
          if (mp) programmePatterns.add(mp);
        }
      }
      const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const trained = new Set<string>();
      let sessions7 = 0;
      for (const g of graphs) {
        if (g.session.startedAt < cutoff) continue;
        sessions7 += 1;
        for (const ex of g.exercises) {
          const mp = patternById.get(ex.exerciseId);
          if (mp) trained.add(mp);
        }
      }
      await writeRule(coverageObservation([...programmePatterns], trained, sessions7));
    }
  }

  // Recovery observation: descriptive tip from the latest check-in only.
  if (profileId) {
    const latestRecovery = (await repos.wellbeing.listRecoveryEntries(profileId, 1))[0] ?? null;
    await writeRule(recoveryObservation(latestRecovery, Date.now()));
  }

  // Deload suggestion: ≥3 consecutive weeks where a prescribed exercise had
  // ALL sets at the top of its range, plus ≥6 sessions in that window.
  if (schedule) {
    const programme = await repos.programmes.getProgramme(schedule.planId);
    if (programme) {
      const prescriptionTargets = new Map<string, string | null>();
      for (const day of programme.days) {
        for (const p of day.prescriptions) {
          if (!prescriptionTargets.has(p.exerciseId)) {
            prescriptionTargets.set(p.exerciseId, p.targetReps);
          }
        }
      }
      const weekOf = (iso: string) => weekStartOf(new Date(iso).toISOString().slice(0, 10));
      const byWeek = new Map<string, boolean>();
      for (const g of graphs) {
        const started = g.session.startedAt;
        if (!started) continue;
        const key = weekOf(started);
        let weekHit = byWeek.get(key) ?? false;
        for (const ex of g.exercises) {
          const target = prescriptionTargets.get(ex.exerciseId);
          const range = parseRepTarget(target ?? null);
          if (!range) continue;
          const sets = g.setsByExercise.get(ex.id) ?? [];
          if (sets.length === 0) continue;
          const allTop = sets.every((set) => (set.reps ?? 0) >= range.max);
          if (allTop) weekHit = true;
        }
        byWeek.set(key, weekHit);
      }
      const weeks = [...byWeek.keys()].sort();
      let consecutiveTop = 0;
      for (let i = weeks.length - 1; i >= 0; i -= 1) {
        if (byWeek.get(weeks[i]!)) consecutiveTop += 1;
        else break;
      }
      await writeRule(deloadSuggestion(consecutiveTop, graphs.length));
    }
  }

  void existing;
  return written;
}

async function findPrescriptionForExercise(
  repos: FormeRepositories,
  exerciseId: string,
): Promise<{ targetReps: string | null; targetSets: number | null } | null> {
  const schedule = await repos.settings.get(SETTINGS_KEYS.scheduleState);
  if (!schedule) return null;
  const programme = await repos.programmes.getProgramme(schedule.planId);
  if (!programme) return null;
  for (const day of programme.days) {
    const found = day.prescriptions.find((p) => p.exerciseId === exerciseId);
    if (found) return { targetReps: found.targetReps, targetSets: found.targetSets };
  }
  return null;
}

export { nowIso };
