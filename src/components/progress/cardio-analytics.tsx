"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/common/empty-state";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  cardioByWeek,
  cardioPrs,
  distanceTrend,
  paceTrend,
  type CardioPr,
} from "@/modules/analytics/compute";
import type { CardioSessionRecord } from "@/core/types/training";

type LoadState = "loading" | "ready" | "unavailable";

const ACTIVITY_LABELS: Record<string, string> = {
  walking: "Walking",
  running: "Running",
  cycling: "Cycling",
  exercise_cycle: "Exercise bike",
  rowing: "Rowing",
  swimming: "Swimming",
  elliptical: "Elliptical",
  stair_climber: "Stair climber",
  jump_rope: "Jump rope",
  other: "Other",
};

function activityLabel(activity: string): string {
  return ACTIVITY_LABELS[activity] ?? activity;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatPace(secPerKm: number): string {
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")} /km`;
}

/**
 * Cardio analytics (Stage 2.2): activity-scoped personal bests, pace and
 * distance trends, and weekly consistency. Comparisons never cross
 * activities — a 5 km run is never compared with a 20 km ride.
 */
export function CardioAnalytics() {
  const mounted = useMounted();
  const [state, setLoadState] = useState<LoadState>("loading");
  const [sessions, setSessions] = useState<CardioSessionRecord[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState<0 | 1>(1);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setLoadState("ready");
      return;
    }
    const rows = await repos.cardio.list(profileId, 200);
    setSessions(rows);
    setWeekStart(((await repos.settings.get("app.weekStartDay" as never)) as 0 | 1 | null) ?? 1);
    const prs = cardioPrs(rows);
    setSelected(prs[0]?.activity ?? null);
    setLoadState("ready");
  }, []);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (err) {
        console.error("[forme] cardio analytics load failed:", err);
        setLoadState("unavailable");
      }
    })();
  }, [mounted, load]);

  const prs: CardioPr[] = useMemo(() => cardioPrs(sessions), [sessions]);
  const pace = useMemo(() => (selected ? paceTrend(sessions, selected) : []), [sessions, selected]);
  const distance = useMemo(
    () => (selected ? distanceTrend(sessions, selected) : []),
    [sessions, selected],
  );
  const weekly = useMemo(() => cardioByWeek(sessions, weekStart), [sessions, weekStart]);

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading cardio analytics">
        <div className="h-40 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }
  if (state === "unavailable") {
    return (
      <EmptyState title="Storage unavailable" description="Cardio analytics could not load from local storage." />
    );
  }
  if (sessions.length === 0) {
    return (
      <EmptyState
        title="No cardio sessions yet"
        description="Log a session on the Activity page and your distance, pace and consistency trends appear here — always compared within the same activity."
      />
    );
  }

  const paceData = pace.slice(-12).map((p) => ({
    date: shortDate(p.startedAt),
    paceMinPerKm: Math.round((p.paceSecPerKm / 60) * 100) / 100,
  }));
  const distanceData = distance.slice(-12).map((d) => ({
    date: shortDate(d.startedAt),
    km: Math.round((d.distanceMeters / 1000) * 100) / 100,
  }));
  const recent = sessions.slice(0, 8);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Cardio personal bests</CardTitle>
          <CardDescription>
            Bests are scoped per activity — distance, pace and duration are only ever compared
            within the same activity type.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {prs.map((pr) => (
            <div key={pr.activity} className="rounded-lg border p-3 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-medium">{activityLabel(pr.activity)}</p>
                <p className="text-muted-foreground">{pr.sessions} sessions</p>
              </div>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <dt className="text-muted-foreground">Best distance</dt>
                  <dd>{pr.bestDistanceMeters ? `${(pr.bestDistanceMeters / 1000).toFixed(2)} km` : "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Best pace</dt>
                  <dd>{pr.bestPaceSecPerKm ? formatPace(pr.bestPaceSecPerKm) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Longest</dt>
                  <dd>{pr.bestDurationMinutes} min</dd>
                </div>
              </dl>
            </div>
          ))}
        </CardContent>
      </Card>

      {paceData.length > 1 || distanceData.length > 1 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Trends by activity</CardTitle>
            {prs.length > 1 ? (
              <div className="flex flex-wrap gap-1 pt-1">
                {prs.map((pr) => (
                  <button
                    key={pr.activity}
                    onClick={() => setSelected(pr.activity)}
                    aria-pressed={selected === pr.activity}
                    className={`rounded-full border px-3 py-1.5 text-xs min-h-[36px] ${
                      selected === pr.activity ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {activityLabel(pr.activity)}
                  </button>
                ))}
              </div>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            {paceData.length > 1 ? (
              <div>
                <p className="mb-1 text-sm font-medium">Pace — {activityLabel(selected!)}</p>
                <p className="mb-2 text-xs text-muted-foreground">
                  Minutes per kilometre (lower is faster). Only sessions with both distance and
                  duration contribute.
                </p>
                <div className="h-40" role="img" aria-label={`Pace trend: ${paceData.map((d) => `${d.date}: ${d.paceMinPerKm} minutes per kilometre`).join(", ")}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={paceData} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis fontSize={11} tickLine={false} axisLine={false} width={44} />
                      <Tooltip formatter={(v) => [`${Number(v)} min/km`, "Pace"] as [string, string]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                      <Line type="monotone" dataKey="paceMinPerKm" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : null}
            {distanceData.length > 1 ? (
              <div>
                <p className="mb-1 text-sm font-medium">Distance — {activityLabel(selected!)}</p>
                <p className="mb-2 text-xs text-muted-foreground">Kilometres per session, chronological.</p>
                <div className="h-40" role="img" aria-label={`Distance trend: ${distanceData.map((d) => `${d.date}: ${d.km} kilometres`).join(", ")}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={distanceData} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis fontSize={11} tickLine={false} axisLine={false} width={44} />
                      <Tooltip formatter={(v) => [`${Number(v)} km`, "Distance"] as [string, string]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                      <Line type="monotone" dataKey="km" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Cardio consistency</CardTitle>
          <CardDescription>Sessions per week across all activities (last {Math.min(weekly.length, 8)} active weeks).</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-36" role="img" aria-label={`Weekly cardio sessions: ${weekly.slice(-8).map((w) => `${w.weekStart}: ${w.sessions}`).join(", ")}`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weekly.slice(-8).map((w) => ({ week: w.weekStart.slice(5).replace("-", "/"), sessions: w.sessions }))} margin={{ top: 4, right: 8, bottom: 0, left: -24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="week" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={40} />
                <Tooltip formatter={(v) => [`${Number(v)}`, "Sessions"] as [string, string]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                <Line type="monotone" dataKey="sessions" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Recent sessions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {recent.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="font-medium">{activityLabel(s.activity)}</p>
                <p className="text-xs text-muted-foreground">{shortDate(s.startedAt)} · {s.durationMinutes} min{s.effort ? ` · effort ${s.effort}/10` : ""}</p>
              </div>
              <p className="font-medium">{s.distanceMeters ? `${(s.distanceMeters / 1000).toFixed(2)} km` : "—"}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
