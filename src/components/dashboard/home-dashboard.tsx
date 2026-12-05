"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CircleAlert,
  ClipboardCheck,
  Dumbbell,
  HeartPulse,
  Loader2,
  Play,
  Timer,
  Trophy,
} from "lucide-react";
import { OnboardingCta } from "@/components/dashboard/onboarding-cta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/common/page-header";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import type { ProgrammeWithDays } from "@/lib/repositories/programme.repo";
import type { WorkoutSessionRecord } from "@/core/types/workout";
import type { CoachInsightRecord } from "@/core/types/misc";
import type { RecoveryEntryRecord } from "@/core/types/wellbeing";
import { SETTINGS_KEYS } from "@/core/types/settings";
import type { ScheduleState } from "@/core/types/settings";
import { computeNextSession, describeRecoveryState, evaluateRecovery } from "@/modules/workout-engine";
import { currentLocalDay } from "@/core/domain/day";

/**
 * Home experience (Phase 3): the next useful action first — resume an active
 * session, today's planned workout, a lightweight recovery check-in, the
 * weekly activity count and recent history. Not an analytics dashboard.
 */

type LoadState = "loading" | "onboarding" | "ready" | "unavailable";

interface HomeData {
  profileName: string;
  programme: ProgrammeWithDays | null;
  schedule: ScheduleState | null;
  nextDayIndex: number | null;
  nextReason: string | null;
  activeSession: WorkoutSessionRecord | null;
  recent: WorkoutSessionRecord[];
  insights: CoachInsightRecord[];
  latestRecovery: RecoveryEntryRecord | null;
  recoverySummary: string;
  recoveryDecisionKind: string;
  weekSessionCount: number;
  catalogueImported: boolean;
}

export function HomeDashboard() {
  const mounted = useMounted();
  const [state, setState] = useState<LoadState>("loading");
  const [data, setData] = useState<HomeData | null>(null);
  const [checkInSaving, setCheckInSaving] = useState(false);
  const [checkInSaved, setCheckInSaved] = useState(false);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setState("onboarding");
      return;
    }
    const profile = await repos.profiles.getCurrent();
    const programme = await repos.programmes.getActiveProgramme(profileId);
    const schedule = await repos.settings.get(SETTINGS_KEYS.scheduleState);
    const activeSession = await repos.workouts.getActiveSession(profileId);
    const recent = await repos.workouts.listSessions(profileId, { status: "completed", limit: 5 });
    const insights = (await repos.records.listInsights(profileId, 3)).filter((i) => !i.dismissedAt);
    const recoveryEntries = await repos.wellbeing.listRecoveryEntries(profileId, 1);
    const latestRecovery = recoveryEntries[0] ?? null;
    const lastSleep = await repos.wellbeing.getLatestSleepEntry(profileId);

    // Weekly activity: completed sessions in the last 7 days.
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const weekSessions = await repos.workouts.listSessions(profileId, { status: "completed", limit: 30 });
    const weekSessionCount = weekSessions.filter((s) => s.startedAt >= weekAgo).length;

    // Next session + recovery state for TODAY.
    let nextDayIndex: number | null = null;
    let nextReason: string | null = null;
    if (programme && schedule) {
      const next = computeNextSession(
        programme,
        schedule,
        recent.map((s) => ({ dayId: s.dayId, startedAt: s.startedAt })),
      );
      nextDayIndex = next.dayIndex;
      nextReason = next.reason;
    } else if (programme) {
      nextDayIndex = 0;
    }

    const nextDay = programme && nextDayIndex !== null ? programme.days[nextDayIndex] : null;
    const decision = evaluateRecovery({
      latestRecovery,
      lastSleep,
      consistencyStreak: 0,
      upcomingDayPatterns: nextDay?.patternFocus ?? [],
      recentPatternLoad: {},
    });

    const status = await repos.exercises.count();
    const catalogueMeta = await repos.settings.getExerciseCatalogueMeta();

    setData({
      profileName: profile?.name ?? "there",
      programme,
      schedule,
      nextDayIndex,
      nextReason,
      activeSession,
      recent,
      insights,
      latestRecovery,
      recoverySummary: describeRecoveryState(latestRecovery, lastSleep),
      recoveryDecisionKind: decision.kind,
      weekSessionCount,
      catalogueImported: catalogueMeta !== null && status > 0,
    });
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

  const dismissInsight = async (insightId: string) => {
    try {
      const repos = await getClientRepos();
      const profileId = await repos.settings.getCurrentProfileId();
      if (!profileId) return;
      await repos.records.dismissInsight(profileId, insightId);
      await load();
    } catch (err) {
      console.error("[forme] insight dismiss failed:", err);
    }
  };

  const quickCheckIn = async (soreness: number, fatigue: number) => {
    setCheckInSaving(true);
    try {
      const repos = await getClientRepos();
      const profileId = await repos.settings.getCurrentProfileId();
      if (!profileId) return;
      const day = currentLocalDay(new Date());
      await repos.wellbeing.upsertRecoveryEntry({
        profileId,
        localDate: day.localDate,
        utcOffsetMinutes: day.utcOffsetMinutes,
        soreness,
        fatigue,
        motivation: null,
        stress: null,
        note: null,
      });
      setCheckInSaved(true);
      await load();
    } finally {
      setCheckInSaving(false);
    }
  };

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-10 w-56 animate-pulse rounded-md bg-muted" />
        <div className="h-36 animate-pulse rounded-lg bg-muted" />
        <div className="h-28 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (state === "onboarding") {
    return (
      <div className="space-y-10">
        {/* Every page has exactly one h1 — including the fresh-visitor home. */}
        <PageHeader eyebrow="Home" title="FORME" description="Build yourself." />
        <OnboardingCta />
      </div>
    );
  }

  if (state === "unavailable" || !data) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Home" title="FORME" description="Build yourself." />
        <Card>
          <CardContent className="pt-5 text-sm text-muted-foreground" role="alert">
            Storage is unavailable in this browser context, so your training data cannot be loaded.
          </CardContent>
        </Card>
      </div>
    );
  }

  const nextDay = data.programme && data.nextDayIndex !== null ? data.programme.days[data.nextDayIndex] : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Home"
        title={`Ready to train, ${data.profileName}?`}
        description="Your next useful action first — everything else is one tap away."
      />

      {/* Active session — resume first */}
      {data.activeSession ? (
        <Card className="border-accent bg-accent-soft/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Play aria-hidden="true" className="size-5 text-accent" />
              Workout in progress: {data.activeSession.name}
            </CardTitle>
            <CardDescription>
              Started {new Date(data.activeSession.startedAt).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" })} — your sets and rest timer are saved.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/workouts/active">Resume workout</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* Today's planned workout */}
      {nextDay && !data.activeSession ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Today&apos;s session</CardTitle>
            <CardDescription>
              {nextDay.day.name} · {nextDay.day.focus} · est. {nextDay.estimatedMinutes ?? "—"} min
              {data.recoveryDecisionKind !== "keep" ? " · adjusted for recovery" : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.nextReason ? <p className="text-xs text-muted-foreground">{data.nextReason}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href={`/workouts/day/${data.nextDayIndex}`}>Preview & start</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/workouts">
                  Programme <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!data.programme ? (
        <Card className="border-dashed">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">No programme yet</CardTitle>
            <CardDescription>
              Generate your personalised programme from your training profile — deterministic,
              explainable, adapted to your equipment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/workouts">Go to Workouts</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* Recovery check-in */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardCheck aria-hidden="true" className="size-5 text-accent" />
            How do you feel today?
          </CardTitle>
          <CardDescription>
            Optional, takes 5 seconds. {data.recoverySummary}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {checkInSaved ? (
            <p className="text-sm text-accent">Check-in saved — your next session adapts to it.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={checkInSaving} onClick={() => void quickCheckIn(2, 2)}>
                Fresh
              </Button>
              <Button variant="outline" size="sm" disabled={checkInSaving} onClick={() => void quickCheckIn(3, 3)}>
                OK
              </Button>
              <Button variant="outline" size="sm" disabled={checkInSaving} onClick={() => void quickCheckIn(4, 4)}>
                Sore & tired
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href="/activity">Full check-in</Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Weekly activity + quick actions */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity aria-hidden="true" className="size-5 text-accent" />
              This week
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {data.weekSessionCount}
              <span className="ml-1 text-sm font-normal text-muted-foreground">
                session{data.weekSessionCount === 1 ? "" : "s"} in 7 days
              </span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Consistency over intensity — no guilt for missed days, the plan adapts.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Quick actions</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/activity?tab=cardio">
                <HeartPulse aria-hidden="true" className="size-4" /> Log a cardio session
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/activity?tab=sleep">
                <Timer aria-hidden="true" className="size-4" /> Log sleep
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/progress">
                <Trophy aria-hidden="true" className="size-4" /> Progress & records
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Coach insights (deterministic, with reasons) */}
      {data.insights.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Coach notes</CardTitle>
            <CardDescription>Every note is derived from your own data, with its reason.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.insights.map((insight) => {
              const payload = insight.payload as { message?: string };
              return (
                <div key={insight.id} className="rounded-md border border-border bg-secondary/40 px-3 py-2 text-sm">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <Badge variant={insight.severity === "warning" ? "outline" : "accent"}>
                      {insight.kind}
                    </Badge>
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => void dismissInsight(insight.id)}
                    >
                      Dismiss
                    </button>
                  </div>
                  <p className="leading-relaxed">{payload.message ?? "—"}</p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {/* Recent sessions */}
      {data.recent.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Recent sessions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.recent.map((s) => (
              <Link
                key={s.id}
                href={`/workouts/history/${s.id}`}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm transition-colors hover:bg-secondary"
              >
                <span className="truncate">
                  {s.name}{" "}
                  <span className="text-xs text-muted-foreground">
                    · {new Date(s.startedAt).toLocaleDateString("en", { dateStyle: "medium" })}
                  </span>
                </span>
                <Dumbbell aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
            <Button asChild variant="ghost" size="sm">
              <Link href="/workouts/history">All history</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {!data.catalogueImported ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CircleAlert aria-hidden="true" className="size-3.5" />
          The exercise catalogue is not imported yet — the{" "}
          <Link href="/exercises" className="text-accent hover:underline">
            Exercises page
          </Link>{" "}
          has the one-tap import.
        </p>
      ) : null}

      {checkInSaving ? <Loader2 aria-hidden="true" className="size-4 animate-spin text-muted-foreground" /> : null}
    </div>
  );
}
