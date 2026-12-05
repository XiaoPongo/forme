"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CircleAlert, Loader2, Trophy } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { estimateOneRepMaxKg } from "@/modules/workout-engine";

/**
 * Exercise progress (Phase 3): load/rep/volume progression per exercise with
 * Recharts, PRs, and training frequency. The estimated 1RM is Epley with
 * RIR adjustment and is only computed for reliable sets (≤ 12 effective reps)
 * — never extrapolated beyond the data.
 */

type LoadState = "loading" | "ready" | "unavailable";

interface ExerciseSeries {
  exerciseId: string;
  name: string;
  points: Array<{
    date: string;
    label: string;
    bestWeight: number | null;
    volume: number;
    est1rm: number | null;
    totalReps: number;
  }>;
  sessionCount: number;
}

interface PrRow {
  exerciseName: string;
  type: string;
  value: number;
  unit: string;
  achievedAt: string;
  note: string | null;
}

export function ExerciseProgress() {
  const mounted = useMounted();
  const [state, setState] = useState<LoadState>("loading");
  const [series, setSeries] = useState<ExerciseSeries[]>([]);
  const [prs, setPrs] = useState<PrRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [weightEntries, setWeightEntries] = useState<Array<{ localDate: string; weightKg: number }>>([]);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setState("ready");
      return;
    }
    const catalogue = await repos.exercises.list();
    const nameById = new Map(catalogue.map((e) => [e.id, e.name] as const));
    const graphs = await repos.workouts.listCompletedSessionGraphs(profileId, 60);

    // Build a per-exercise chronological series.
    const byExercise = new Map<string, ExerciseSeries>();
    // Oldest first so the chart reads left→right.
    const ordered = [...graphs].reverse();
    for (const graph of ordered) {
      for (const ex of graph.exercises) {
        const sets = graph.setsByExercise.get(ex.id) ?? [];
        if (sets.length === 0) continue;
        const entry =
          byExercise.get(ex.exerciseId) ??
          ({
            exerciseId: ex.exerciseId,
            name: nameById.get(ex.exerciseId) ?? ex.exerciseId,
            points: [],
            sessionCount: 0,
          } satisfies ExerciseSeries);
        const bestWeight = sets.reduce<number | null>(
          (best, s) => ((s.weightKg ?? 0) > (best ?? 0) ? s.weightKg : best),
          null,
        );
        const est1rm = sets.reduce<number | null>((best, s) => {
          const est = estimateOneRepMaxKg(s.weightKg ?? 0, s.reps ?? 0, s.rir);
          if (est !== null && (best === null || est > best)) return est;
          return best;
        }, null);
        entry.points.push({
          date: graph.session.startedAt.slice(0, 10),
          label: graph.session.startedAt.slice(5, 10),
          bestWeight,
          volume: sets.reduce((sum, s) => sum + (s.reps ?? 0) * (s.weightKg ?? 0), 0),
          est1rm,
          totalReps: sets.reduce((sum, s) => sum + (s.reps ?? 0), 0),
        });
        entry.sessionCount += 1;
        byExercise.set(ex.exerciseId, entry);
      }
    }
    const seriesList = [...byExercise.values()].sort((a, b) => b.sessionCount - a.sessionCount);
    setSeries(seriesList);
    setSelectedId(seriesList[0]?.exerciseId ?? null);

    const prRows = await repos.records.listPersonalRecords(profileId);
    setPrs(
      prRows.slice(0, 12).map((p) => ({
        exerciseName: nameById.get(p.exerciseId) ?? p.exerciseId,
        type: p.type,
        value: p.value,
        unit: p.unit,
        achievedAt: p.achievedAt,
        note: p.note,
      })),
    );
    const weights = await repos.measurements.listWeightEntries(profileId, { limit: 30 });
    setWeightEntries(weights.map((w) => ({ localDate: w.localDate, weightKg: w.weightKg })).reverse());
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

  const selected = useMemo(() => series.find((s) => s.exerciseId === selectedId) ?? null, [series, selectedId]);

  if (!mounted || state === "loading") {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-5 animate-spin" />
      </div>
    );
  }

  if (state === "unavailable") {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Storage unavailable"
        description="IndexedDB is unavailable, so progress data cannot be loaded."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Tab content inside the Progress hub — the hub owns the page h1. */}
      <PageHeader
        headingLevel={2}
        eyebrow="Progress"
        title="Progress"
        description="Load, volume and estimated strength trends from your own logged sessions — no invented numbers, no extrapolation."
      />

      {series.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="No logged sets yet"
          description="Complete a few workouts and your progression charts and personal records appear here."
          action={
            <Link href="/workouts" className="text-sm text-accent hover:underline">
              Open the programme
            </Link>
          }
        />
      ) : (
        <>
          {/* Exercise picker */}
          <div className="flex flex-wrap gap-2">
            {series.slice(0, 12).map((s) => (
              <button
                key={s.exerciseId}
                type="button"
                aria-pressed={selectedId === s.exerciseId}
                onClick={() => setSelectedId(s.exerciseId)}
                className={`min-h-9 cursor-pointer rounded-full border px-3 text-sm transition-colors ${
                  selectedId === s.exerciseId ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary"
                }`}
              >
                {s.name} ({s.sessionCount})
              </button>
            ))}
          </div>

          {selected ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{selected.name}</CardTitle>
                <CardDescription>
                  {selected.sessionCount} session{selected.sessionCount === 1 ? "" : "s"} logged. Solid line: best set weight (kg). Dashed: estimated 1RM (Epley, reps-in-reserve adjusted — an estimate, only for reliable sets).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={selected.points} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border, #ddd)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} width={40} />
                      <Tooltip
                        contentStyle={{ fontSize: 12, background: "var(--color-card, #fff)", border: "1px solid var(--color-border, #ddd)" }}
                        formatter={(value) => [String(value), ""]}
                      />
                      <Line type="monotone" dataKey="bestWeight" stroke="#84cc16" strokeWidth={2} dot={false} name="Best weight (kg)" connectNulls />
                      <Line type="monotone" dataKey="est1rm" stroke="#71717a" strokeWidth={1.5} strokeDasharray="6 4" dot={false} name="Est. 1RM (kg)" connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Latest session: {selected.points.length > 0 ? selected.points[selected.points.length - 1]!.label : "—"}
                  {selected.points.length > 1
                    ? (() => {
                        const first = selected.points[0]!.bestWeight ?? 0;
                        const last = selected.points[selected.points.length - 1]!.bestWeight ?? 0;
                        if (first === 0 || last === 0) return "";
                        const diff = last - first;
                        return ` · best weight ${diff >= 0 ? "+" : ""}${diff} kg since first logged session`;
                      })()
                    : ""}
                </p>
              </CardContent>
            </Card>
          ) : null}

          {/* PRs */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Personal records</CardTitle>
              <CardDescription>Detected automatically from logged sets — estimates are labelled as estimates.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {prs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No records yet — they appear after your first sessions.</p>
              ) : (
                prs.map((pr, i) => (
                  <div key={i} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{pr.exerciseName}</p>
                      <p className="text-xs text-muted-foreground">{pr.note ?? pr.type}</p>
                    </div>
                    <Badge variant="accent">
                      {pr.value.toLocaleString("en")} {pr.unit}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Body weight */}
          {weightEntries.length > 1 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Body weight</CardTitle>
                <CardDescription>From your measurement log (Activity tab).</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={weightEntries} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border, #ddd)" />
                      <XAxis dataKey="localDate" tick={{ fontSize: 10 }} tickFormatter={(v: string) => v.slice(5)} />
                      <YAxis tick={{ fontSize: 11 }} width={40} domain={["auto", "auto"]} />
                      <Tooltip contentStyle={{ fontSize: 12 }} formatter={(v) => [`${String(v)} kg`, "Weight"]} />
                      <Line type="monotone" dataKey="weightKg" stroke="#84cc16" strokeWidth={2} dot={false} name="Weight (kg)" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
