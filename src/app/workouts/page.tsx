"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CircleAlert,
  Dumbbell,
  HeartPulse,
  Loader2,
  Repeat2,
  Sparkles,
  Timer,
} from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import type { ProgrammeWithDays } from "@/lib/repositories/programme.repo";
import type { WorkoutPlanRecord } from "@/core/types/workout";
import type { TrainingProfileRecord } from "@/core/types/training";
import {
  computeNextSession,
  cooldownGuidanceFor,
  warmupGuidanceFor,
} from "@/modules/workout-engine";
import { SETTINGS_KEYS } from "@/core/types/settings";
import type { ScheduleState } from "@/core/types/settings";
import { patternLabel } from "@/components/exercises/pattern-label";

/**
 * Programme overview (Phase 3): the active programme with its weekly
 * structure, the next scheduled session, generation/refresh with recorded
 * reasons, and adaptive controls (skip a day). The workout PREVIEW lives at
 * /workouts/day/[dayIndex]; execution at /workouts/active.
 */

type LoadState = "loading" | "ready" | "empty" | "unavailable";

export default function WorkoutsPage() {
  const mounted = useMounted();
  const [state, setState] = useState<LoadState>("loading");
  const [programme, setProgramme] = useState<ProgrammeWithDays | null>(null);
  const [training, setTraining] = useState<TrainingProfileRecord | null>(null);
  const [schedule, setSchedule] = useState<ScheduleState | null>(null);
  const [nextDayIndex, setNextDayIndex] = useState<number | null>(null);
  const [nextReason, setNextReason] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [versions, setVersions] = useState<WorkoutPlanRecord[]>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [skipNote, setSkipNote] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setState("empty");
      return;
    }
    const activeProgramme = await repos.programmes.getActiveProgramme(profileId);
    const trainingProfile = await repos.training.get(profileId);
    const scheduleState = await repos.settings.get(SETTINGS_KEYS.scheduleState);
    const active = await repos.workouts.getActiveSession(profileId);

    setProgramme(activeProgramme);
      setVersions(await repos.programmes.listVersions(profileId));
    setTraining(trainingProfile);
    setSchedule(scheduleState);
    setActiveSessionId(active?.id ?? null);

    if (activeProgramme && scheduleState) {
      const sessions = await repos.workouts.listSessions(profileId, { status: "completed", limit: 10 });
      const next = computeNextSession(
        activeProgramme,
        scheduleState,
        sessions.map((s) => ({ dayId: s.dayId, startedAt: s.startedAt })),
      );
      setNextDayIndex(next.dayIndex);
      setNextReason(next.reason);
    } else if (activeProgramme) {
      setNextDayIndex(0);
    }
    setState("ready");
  }, []);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (err) {
        console.error("[forme] load failed:", err);
        setState("unavailable");
      }
    })();
  }, [mounted, load]);

  const generate = async () => {
    setGenerating(true);
    setGenerateError(null);
    try {
      const repos = await getClientRepos();
      const profileId = await repos.settings.getCurrentProfileId();
      if (!profileId) throw new Error("No profile found.");
      const { generateAndActivateProgramme } = await import("@/modules/workout-engine");
      const superseded = programme?.plan.id ?? null;
      await generateAndActivateProgramme(repos, profileId, {
        changeReason: superseded ? "regenerated at user request" : "first generation",
        supersededPlanId: superseded,
      });
      await load();
    } catch (error) {
      setGenerateError(error instanceof Error ? error.message : "Generation failed. Is the exercise catalogue imported?");
    } finally {
      setGenerating(false);
    }
  };

  const restore = async (planId: string) => {
    setRestoringId(planId);
    try {
      const repos = await getClientRepos();
      const profileId = await repos.settings.getCurrentProfileId();
      if (!profileId) return;
      await repos.programmes.restoreVersion(profileId, planId);
      // Pointer resets to day 0 of the restored version (documented in the UI).
      const { writeSchedule } = await import("@/modules/workout-engine");
      await writeSchedule(repos, {
        planId,
        nextDayIndex: 0,
        skippedDayIndexes: [],
        updatedAt: new Date().toISOString(),
      } as ScheduleState);
      await load();
    } catch (error) {
      setGenerateError(error instanceof Error ? error.message : "Restore failed.");
    } finally {
      setRestoringId(null);
    }
  };

  const skipNextDay = async () => {
    if (!schedule || nextDayIndex === null || !programme) return;
    const { writeSchedule } = await import("@/modules/workout-engine");
    const repos = await getClientRepos();
    const nextState: ScheduleState = {
      ...schedule,
      nextDayIndex: (nextDayIndex + 1) % Math.max(1, programme.days.length),
      skippedDayIndexes: [...new Set([...schedule.skippedDayIndexes, nextDayIndex])],
      updatedAt: new Date().toISOString(),
    };
    await writeSchedule(repos, nextState);
    // The note renders ONLY after the reload — the confirmation must never
    // appear while the schedule still shows the old pointer (tested by e2e).
    await load();
    setSkipNote(
      "Session skipped — the schedule moves to the next session and missed work is never stacked.",
    );
  };

  const versionInfo = useMemo(() => {
    if (!programme) return null;
    const created = new Date(programme.plan.createdAt);
    return `created ${created.toLocaleDateString(undefined, { dateStyle: "medium" })}`;
  }, [programme]);

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading programme">
        <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
        <div className="h-40 animate-pulse rounded-lg bg-muted" />
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (state === "unavailable") {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Storage unavailable"
        description="IndexedDB is unavailable in this browser context, so the programme cannot be loaded."
      />
    );
  }

  if (state === "empty" || !training) {
    return (
      <div>
        <PageHeader eyebrow="Training" title="Workouts" description="Your deterministic training programme lives here." />
        <EmptyState
          icon={Dumbbell}
          title="Set up FORME first"
          description="Onboarding creates your training profile — goals, experience, equipment and schedule — which the engine turns into a personalised programme."
          action={
            <Button asChild>
              <Link href="/onboarding">Start setup</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const noProgramme = !programme;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Training"
        title="Workouts"
        description="Your programme is generated by deterministic, explainable rules from your goals, equipment, schedule and history — never random."
      />

      {activeSessionId ? (
        <Card className="border-accent">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
            <div>
              <p className="text-sm font-medium">A workout is in progress.</p>
              <p className="text-xs text-muted-foreground">Resume it — your sets and rest timer are exactly where you left them.</p>
            </div>
            <Button asChild>
              <Link href="/workouts/active">Resume workout</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {noProgramme ? (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="text-base">No programme yet</CardTitle>
            <CardDescription>
              Generate your first programme from your training profile. It needs the exercise
              catalogue ({" "}
              <Link href="/exercises" className="text-accent hover:underline">
                import it on the Exercises page
              </Link>{" "}
              if not done — one-time download).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => void generate()} disabled={generating}>
              {generating ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Sparkles aria-hidden="true" className="size-4" />}
              {generating ? "Building programme…" : "Generate programme"}
            </Button>
            {generateError ? (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {generateError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Programme summary */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{programme!.plan.name}</CardTitle>
              <CardDescription>{programme!.plan.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="accent">{programme!.days.length} sessions/week</Badge>
                <Badge variant="outline">repeatable week</Badge>
                {versionInfo ? <Badge variant="outline">{versionInfo}</Badge> : null}
              </div>
              {nextDayIndex !== null ? (
                <div className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-sm">
                  <p className="font-medium">Next session: {programme!.days[nextDayIndex]?.day.name ?? "—"}</p>
                  {nextReason ? <p className="mt-0.5 text-xs text-muted-foreground">{nextReason}</p> : null}
                  {skipNote ? (
                    <p role="status" className="mt-0.5 text-xs text-muted-foreground">
                      {skipNote}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void generate()} disabled={generating} variant="outline" size="sm">
                  {generating ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Repeat2 aria-hidden="true" className="size-4" />}
                  Regenerate programme
                </Button>
                {nextDayIndex !== null && !activeSessionId ? (
                  <>
                    <Button asChild size="sm">
                      <Link href={`/workouts/day/${nextDayIndex}`}>Open next session</Link>
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => void skipNextDay()} title="Moves the schedule to the next session — skipped work never accumulates">
                      Skip this session
                    </Button>
                  </>
                ) : null}
              </div>
              {generateError ? (
                <p role="alert" className="text-sm text-destructive">
                  {generateError}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Skipping moves the schedule to the next session — skipped work never accumulates
                into a backlog. Regenerating creates a NEW programme version — the previous one
                is archived, and your completed sessions stay untouched.
              </p>
            </CardContent>
          </Card>

          {/* Weekly structure */}
          <div className="grid gap-3 sm:grid-cols-2">
            {programme!.days.map((day, index) => {
              const isNext = index === nextDayIndex;
              const strengthCount = day.prescriptions.filter((p) => p.prescriptionType === "strength").length;
              const cardio = day.prescriptions.find((p) => p.prescriptionType === "cardio");
              return (
                <Card key={day.day.id} className={isNext ? "border-accent" : undefined}>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center justify-between text-base">
                      {day.day.name}
                      {isNext ? <Badge variant="accent">Next</Badge> : null}
                    </CardTitle>
                    <CardDescription>
                      {day.day.focus} · est. {day.estimatedMinutes ?? day.prescriptions.length * 8} min
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {cardio ? (
                      <p className="flex items-center gap-1.5 text-muted-foreground">
                        <HeartPulse aria-hidden="true" className="size-4 text-accent" />
                        {cardio.cardio?.activityHint} — {cardio.cardio?.targetMinutes} min
                      </p>
                    ) : null}
                    {strengthCount > 0 ? (
                      <p className="flex items-center gap-1.5 text-muted-foreground">
                        <Dumbbell aria-hidden="true" className="size-4 text-accent" />
                        {strengthCount} exercise{strengthCount === 1 ? "" : "s"} ·{" "}
                        {day.prescriptions.reduce((sum, p) => sum + p.targetSets, 0)} sets
                      </p>
                    ) : null}
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Timer aria-hidden="true" className="size-3.5" />
                      {day.patternFocus.map((f) => patternLabel(f)).slice(0, 3).join(" · ") || "—"}
                    </p>
                    <div className="pt-1">
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/workouts/day/${index}`}>Preview & start</Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Warm-up / cool-down guidance */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Session bookends</CardTitle>
              <CardDescription>Session-type-specific guidance — generic stretching is never mandatory.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
              <div>
                <p className="font-medium text-foreground">Warm-up (strength days)</p>
                <p className="mt-1 leading-relaxed">{warmupGuidanceFor("strength")}</p>
              </div>
              <div>
                <p className="font-medium text-foreground">Cool-down (strength days)</p>
                <p className="mt-1 leading-relaxed">{cooldownGuidanceFor("strength")}</p>
              </div>
            </CardContent>
          </Card>

          {/* Coverage */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Coverage</CardTitle>
              <CardDescription>
                Assessed over classified movement patterns only — never a claim of complete muscular balance.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-1.5">
                {[...new Set(programme!.days.flatMap((d) => d.prescriptions.map((p) => p.slotPattern).filter(Boolean)))].map(
                  (pattern) => (
                    <Badge key={pattern} variant="outline">
                      {patternLabel(pattern!)}
                    </Badge>
                  ),
                )}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Exercises without a curated movement classification are selected by closest muscle
                match and marked in the preview.{" "}
                {training.limitationNote
                  ? `Your limitation note ("${training.limitationNote}") adds extra reps-in-reserve to every prescription.`
                  : null}
              </p>
            </CardContent>
          </Card>

          {/* Version history — restore is explicit and explained */}
          {versions.length > 1 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Version history</CardTitle>
                <CardDescription>
                  Regenerations archive older versions. Restoring a previous version makes it
                  active again and resets the schedule to its first day; completed sessions and
                  history keep their original prescriptions — nothing is overwritten.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {versions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{v.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(v.createdAt).toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" })}
                        {" · "}
                        {v.status === "active" ? "active" : "archived"}
                      </p>
                    </div>
                    {v.status === "active" ? (
                      <Badge variant="accent">Current</Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={restoringId !== null}
                        onClick={() => {
                          if (window.confirm(`Restore "${v.name}"? The schedule restarts from its first day. Completed sessions and history are preserved.`)) {
                            void restore(v.id);
                          }
                        }}
                      >
                        {restoringId === v.id ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
                        Restore
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
