"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/common/empty-state";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { sessionsByDate, volumeByWeek, weeklyStreak, type WeekBucket } from "@/modules/analytics/compute";
import { currentLocalDay } from "@/core/domain/day";
import type { SessionGraph } from "@/modules/workout-engine/types";

type LoadState = "loading" | "ready" | "unavailable";

/**
 * Training consistency (Stage 2.4): completed sessions per week against the
 * planned cadence, week-based streaks, and recent training days. The language
 * is deliberately neutral — rest days are rest, missed weeks break streaks
 * without judgement, and skipped sessions never accumulate into a backlog
 * (the programme pointer simply moves forward).
 */
export function ConsistencyView() {
  const mounted = useMounted();
  const [state, setLoadState] = useState<LoadState>("loading");
  const [buckets, setBuckets] = useState<WeekBucket[]>([]);
  const [daysPerWeek, setDaysPerWeek] = useState<number | null>(null);
  const [recentDates, setRecentDates] = useState<string[]>([]);
  const [activeSessionCount, setActiveSessionCount] = useState(0);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const weekStartDay = ((await repos.settings.get("app.weekStartDay" as never)) as 0 | 1 | null) ?? 1;
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setLoadState("ready");
      return;
    }
    const [graphs, training, active] = await Promise.all([
      repos.workouts.listCompletedSessionGraphs(profileId, 120),
      repos.training.get(profileId),
      repos.workouts.listSessions(profileId, { status: "active", limit: 5 }),
    ]);
    setBuckets(volumeByWeek(graphs, weekStartDay));
    setDaysPerWeek(training?.daysPerWeek ?? null);
    setActiveSessionCount(active.length);
    const byDate = sessionsByDate(graphs as SessionGraph[]);
    const day = currentLocalDay(new Date());
    const last14: string[] = [];
    const base = new Date(`${day.localDate}T00:00:00Z`);
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(base);
      d.setUTCDate(d.getUTCDate() - i);
      last14.push(d.toISOString().slice(0, 10));
    }
    setRecentDates(last14.filter((d) => (byDate.get(d) ?? 0) > 0));
    setLoadState("ready");
  }, []);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (err) {
        console.error("[forme] consistency load failed:", err);
        setLoadState("unavailable");
      }
    })();
  }, [mounted, load]);

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading consistency view">
        <div className="h-40 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }
  if (state === "unavailable") {
    return (
      <EmptyState title="Storage unavailable" description="Consistency data could not load from local storage." />
    );
  }
  if (buckets.length === 0) {
    return (
      <EmptyState
        title="No completed sessions yet"
        description="Once you finish workouts, this view shows how your training lands across weeks — with your planned cadence for reference, never as a score."
      />
    );
  }

  const last8 = buckets.slice(-8).map((b) => ({
    week: b.weekStart.slice(5).replace("-", "/"),
    sessions: b.sessions,
  }));
  const streak = weeklyStreak(buckets);
  const last = buckets[buckets.length - 1]!;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Sessions per week</CardTitle>
          <CardDescription>
            Completed workouts per week (last {last8.length} active weeks).
            {daysPerWeek ? ` Your plan targets ${daysPerWeek}×/week — the dashed line marks that cadence for reference.` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-44" role="img" aria-label={`Sessions per week: ${last8.map((d) => `${d.week}: ${d.sessions}`).join(", ")}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last8} margin={{ top: 4, right: 8, bottom: 0, left: -24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="week" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={36} />
                <Tooltip formatter={(v) => [`${Number(v)}`, "Completed sessions"] as [string, string]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                {daysPerWeek ? (
                  <ReferenceLine y={daysPerWeek} stroke="var(--accent)" strokeDasharray="4 4" />
                ) : null}
                <Bar dataKey="sessions" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Skipping a session never creates a backlog: the programme simply continues with the
            next session, trimmed to fit where you left off. Empty weeks are rest or life — both
            are fine.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Active-week streak</dt>
              <dd className="font-medium">{streak} {streak === 1 ? "week" : "weeks"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">This week</dt>
              <dd className="font-medium">{last.sessions} sessions</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Trained in last 14 days</dt>
              <dd className="font-medium">{recentDates.length} days</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Interrupted sessions</dt>
              <dd className="font-medium">{activeSessionCount === 0 ? "None" : activeSessionCount}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Interrupted sessions keep every logged set — resume them from Workouts whenever you
            like. Rest days between sessions are part of the plan, not a failure.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
