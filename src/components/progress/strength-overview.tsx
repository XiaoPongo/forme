"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/common/empty-state";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  comparePeriods,
  patternDistribution,
  volumeByWeek,
  weeklyStreak,
  type WeekBucket,
} from "@/modules/analytics/compute";
import type { MovementPattern } from "@/core/types/exercise";

/** Kebab-case → "Kebab case" (same convention as the exercise detail view). */
function humanLabel(value: string): string {
  return value
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

type LoadState = "loading" | "ready" | "unavailable";

const PATTERN_LABELS: Record<string, string> = {
  squat: "Squat",
  hinge: "Hinge",
  "horizontal-push": "Horizontal push",
  "vertical-push": "Vertical push",
  "horizontal-pull": "Horizontal pull",
  "vertical-pull": "Vertical pull",
  lunge: "Lunge",
  carry: "Carry",
  rotation: "Rotation",
  core: "Core",
  "isolated-arm": "Isolated arm",
  "isolated-shoulder": "Isolated shoulder",
  "isolated-calf": "Isolated calf",
  "isolated-quad": "Isolated quad",
  "isolated-hamstring": "Isolated hamstring",
  "cardio-monostructural": "Cardio",
  uncategorised: "Uncategorised",
};

function patternLabel(pattern: string): string {
  return PATTERN_LABELS[pattern] ?? humanLabel(pattern);
}

/**
 * Strength overview (Stage 2.1): weekly volume/sets, movement-pattern
 * distribution and week-over-week comparisons — all from completed session
 * records only. Explanations state exactly how each number is derived.
 */
export function StrengthOverview() {
  const mounted = useMounted();
  const [state, setState] = useState<LoadState>("loading");
  const [buckets, setBuckets] = useState<WeekBucket[]>([]);
  const [patterns, setPatterns] = useState<Array<{ pattern: string; sets: number }>>([]);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const weekStartDay = ((await repos.settings.get("app.weekStartDay" as never)) as 0 | 1 | null) ?? 1;
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setState("ready");
      return;
    }
    const [catalogue, graphs] = await Promise.all([
      repos.exercises.list(),
      repos.workouts.listCompletedSessionGraphs(profileId, 120),
    ]);
    const patternById = new Map<string, MovementPattern | null>(
      catalogue.map((e) => [e.id, e.movementPattern]),
    );
    setBuckets(volumeByWeek(graphs, weekStartDay));
    setPatterns(patternDistribution(graphs, patternById));
    setState("ready");
  }, []);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (err) {
        console.error("[forme] strength overview load failed:", err);
        setState("unavailable");
      }
    })();
  }, [mounted, load]);

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading strength overview">
        <div className="h-40 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }
  if (state === "unavailable") {
    return (
      <EmptyState icon={Loader2} title="Storage unavailable" description="Strength analytics could not load from local storage." />
    );
  }
  if (buckets.length === 0) {
    return (
      <EmptyState
        title="No strength data yet"
        description="Complete your first workout and weekly volume, set counts and movement-pattern distribution appear here — computed from your own logged sets."
      />
    );
  }

  const last = buckets[buckets.length - 1]!;
  const prev = buckets.length > 1 ? buckets[buckets.length - 2]! : null;
  const volumeCompare = prev
    ? comparePeriods("Volume", last.volumeKg, prev.volumeKg, "kg")
    : null;
  const setsCompare = prev ? comparePeriods("Sets", last.sets, prev.sets, "") : null;
  const streak = weeklyStreak(buckets);
  const chartData = buckets.slice(-12).map((b) => ({
    week: b.weekStart.slice(5).replace("-", "/"),
    volume: Math.round(b.volumeKg),
    sets: b.sets,
    sessions: b.sessions,
  }));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Weekly training volume</CardTitle>
          <CardDescription>
            Sum of weight × repetitions across completed sets. Bodyweight sets count towards
            sets and reps but add no volume. Estimated from your logged sets — not a measurement
            of work done beyond what you entered.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-44" role="img" aria-label={`Weekly volume chart: ${chartData.map((d) => `${d.week}: ${d.volume} kilograms`).join(", ")}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="week" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis fontSize={11} tickLine={false} axisLine={false} width={44} />
                <Tooltip
                  formatter={(value) => [`${Number(value).toLocaleString("en")} kg`, "Volume"] as [string, string]}
                  contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }}
                />
                <Bar dataKey="volume" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">This week</dt>
              <dd className="font-medium">{Math.round(last.volumeKg).toLocaleString("en")} kg · {last.sets} sets</dd>
            </div>
            {volumeCompare ? (
              <div>
                <dt className="text-muted-foreground">vs last week</dt>
                <dd className="font-medium">
                  {volumeCompare.current >= volumeCompare.previous ? "+" : ""}
                  {Math.round(volumeCompare.current - volumeCompare.previous).toLocaleString("en")} kg
                </dd>
              </div>
            ) : null}
            {setsCompare ? (
              <div>
                <dt className="text-muted-foreground">Sets</dt>
                <dd className="font-medium">
                  {setsCompare.current} vs {setsCompare.previous}
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-muted-foreground">Active-week streak</dt>
              <dd className="font-medium">{streak} {streak === 1 ? "week" : "weeks"}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Streaks count weeks with at least one completed session. Missed weeks break a streak
            without any judgement — rest is part of training.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Movement-pattern distribution</CardTitle>
          <CardDescription>
            Completed sets grouped by the curated movement pattern of each exercise. Exercises
            without a curated pattern are shown as uncategorised.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-52" role="img" aria-label={`Pattern distribution: ${patterns.map((p) => `${patternLabel(p.pattern)}: ${p.sets} sets`).join(", ")}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={patterns.slice(0, 8).map((p) => ({ name: patternLabel(p.pattern), sets: p.sets }))} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                <XAxis type="number" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" fontSize={11} tickLine={false} axisLine={false} width={110} />
                <Tooltip formatter={(value) => [`${Number(value)} sets`, "Completed sets"] as [string, string]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                <Bar dataKey="sets" fill="var(--accent)" radius={[0, 4, 4, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
