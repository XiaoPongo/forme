"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleAlert, Loader2, Pencil, Trophy } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import type { ExerciseRecord } from "@/core/types/exercise";
import type { WorkoutSetRecord } from "@/core/types/workout";
import { patternLabel } from "@/components/exercises/pattern-label";

/**
 * Session detail (Phase 3): completion summary (right after finishing),
 * set-by-set history, PRs earned, and an EXPLICIT edit workflow (edit sets /
 * delete sets) — completed records are never silently altered.
 */

type LoadState = "loading" | "ready" | "missing" | "unavailable";

interface SessionDetail {
  session: {
    id: string;
    name: string;
    status: string;
    startedAt: string;
    endedAt: string | null;
    localDate: string;
    notes: string | null;
    dayId: string | null;
  };
  exercises: Array<{
    id: string;
    exerciseId: string;
    name: string;
    targetSets: number | null;
    targetReps: string | null;
    slotLabel: string | null;
    slotPattern: string | null;
    sets: WorkoutSetRecord[];
  }>;
  personalRecords: Array<{ type: string; value: number; unit: string; note: string | null }>;
}

export function SessionDetail({ sessionId, justFinished }: { sessionId: string; justFinished: boolean }) {
  const mounted = useMounted();
  const [state, setState] = useState<LoadState>("loading");
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [prNames, setPrNames] = useState<Map<string, string>>(new Map());
  const [exerciseMeta, setExerciseMeta] = useState<Map<string, ExerciseRecord>>(new Map());

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const graph = await repos.workouts.getFullSession(sessionId);
    if (!graph) throw new Error("missing");
    const catalogue = await repos.exercises.list();
    setExerciseMeta(new Map(catalogue.map((e) => [e.id, e])));
    const prs = await repos.records.listPersonalRecords(graph.session.profileId, undefined);
    const sessionPrs = prs.filter((p) => p.workoutSessionId === sessionId);
    const prNameMap = new Map<string, string>();
    for (const pr of sessionPrs) {
      const name = catalogue.find((e) => e.id === pr.exerciseId)?.name ?? pr.exerciseId;
      prNameMap.set(`${pr.type}:${pr.value}`, name);
    }
    setPrNames(prNameMap);
    setDetail({
      session: {
        id: graph.session.id,
        name: graph.session.name,
        status: graph.session.status,
        startedAt: graph.session.startedAt,
        endedAt: graph.session.endedAt,
        localDate: graph.session.localDate,
        notes: graph.session.notes,
        dayId: graph.session.dayId,
      },
      exercises: graph.exercises.map((ex) => ({
        id: ex.id,
        exerciseId: ex.exerciseId,
        name: catalogue.find((e) => e.id === ex.exerciseId)?.name ?? ex.exerciseId,
        targetSets: ex.targetSets,
        targetReps: ex.targetReps,
        slotLabel: ex.slotLabel ?? null,
        slotPattern: ex.slotPattern ?? null,
        sets: graph.setsByExercise.get(ex.id) ?? [],
      })),
      personalRecords: sessionPrs.map((p) => ({ type: p.type, value: p.value, unit: p.unit, note: p.note })),
    });
    setState("ready");
  }, [sessionId]);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (error) {
        setState(error instanceof Error && error.message === "missing" ? "missing" : "unavailable");
      }
    })();
  }, [mounted, load]);

  const summary = useMemo(() => {
    if (!detail) return null;
    let sets = 0;
    let reps = 0;
    let volume = 0;
    let durationSeconds = 0;
    let distance = 0;
    for (const ex of detail.exercises) {
      for (const s of ex.sets) {
        if ((s.reps ?? 0) > 0 || (s.durationSeconds ?? 0) > 0) sets += 1;
        reps += s.reps ?? 0;
        volume += (s.reps ?? 0) * (s.weightKg ?? 0);
        durationSeconds += s.durationSeconds ?? 0;
        distance += s.distanceMeters ?? 0;
      }
    }
    const durationMinutes = detail.session.endedAt
      ? Math.max(1, Math.round((new Date(detail.session.endedAt).getTime() - new Date(detail.session.startedAt).getTime()) / 60000))
      : null;
    return { sets, reps, volume, durationSeconds, distance, durationMinutes };
  }, [detail]);

  const deleteSet = async (setId: string) => {
    setSavingEdit(true);
    try {
      const repos = await getClientRepos();
      await repos.workouts.deleteSet(setId);
      await load();
    } finally {
      setSavingEdit(false);
    }
  };

  if (!mounted || state === "loading") {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-5 animate-spin" />
      </div>
    );
  }

  if (state === "missing" || !detail) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Session not found"
        description="This session does not exist or belongs to a different profile."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/workouts/history">Back to history</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
          <Link href="/workouts/history">
            <ArrowLeft aria-hidden="true" className="size-4" /> History
          </Link>
        </Button>
        <PageHeader
          eyebrow={new Date(detail.session.startedAt).toLocaleDateString("en", { dateStyle: "full" })}
          title={detail.session.name}
          description={
            summary?.durationMinutes
              ? `${summary.durationMinutes} min · ${summary.sets} sets · ${summary.reps} reps${summary.volume > 0 ? ` · ${Math.round(summary.volume).toLocaleString("en")} kg volume` : ""}${summary.distance > 0 ? ` · ${(summary.distance / 1000).toFixed(2)} km` : ""}`
              : "Session in progress or without summary data."
          }
        />
      </div>

      {justFinished ? (
        <Card className="border-accent">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Trophy aria-hidden="true" className="size-5 text-accent" /> Session saved
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="text-muted-foreground">
              {summary && summary.sets > 0
                ? `${summary.sets} sets · ${summary.reps} reps${summary.volume > 0 ? ` · ${Math.round(summary.volume).toLocaleString("en")} kg total volume` : ""} in ${summary.durationMinutes} min.`
                : "The session was saved (no sets were logged)."}
            </p>
            {detail.personalRecords.length > 0 ? (
              <div className="space-y-1">
                <p className="font-medium">Personal records</p>
                {detail.personalRecords.map((pr, i) => (
                  <p key={i} className="text-muted-foreground">
                    {prNames.get(`${pr.type}:${pr.value}`) ?? "—"} — {pr.note ?? pr.type} ({pr.value} {pr.unit})
                  </p>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Exercises with set-by-set history */}
      <div className="space-y-3">
        {detail.exercises.map((ex) => {
          const meta = exerciseMeta.get(ex.exerciseId);
          return (
            <Card key={ex.id}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{ex.name}</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {ex.slotPattern ? `${patternLabel(ex.slotPattern)} · ` : ""}
                  Target: {ex.targetSets ?? "—"} × {ex.targetReps ?? "—"}
                </p>
              </CardHeader>
              <CardContent>
                {ex.sets.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No sets logged.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {ex.sets.map((s, i) => (
                      <li key={s.id} className="flex items-center justify-between rounded-md bg-secondary/50 px-3 py-2 text-sm">
                        <span>
                          Set {i + 1}:{" "}
                          <span className="font-medium">
                            {s.reps !== null
                              ? `${s.reps} reps${(s.weightKg ?? 0) > 0 ? ` @ ${s.weightKg} kg` : ""}`
                              : `${s.durationSeconds ?? 0}s${s.distanceMeters ? ` · ${s.distanceMeters} m` : ""}`}
                          </span>
                          {s.rir !== null ? <span className="text-muted-foreground"> · RIR {s.rir}</span> : null}
                        </span>
                        {editing ? (
                          <Button variant="outline" size="sm" onClick={() => void deleteSet(s.id)} disabled={savingEdit}>
                            Delete
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
                {meta?.instructions && editing ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Corrections delete or add whole sets. Log new sets while the session is active.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Explicit edit workflow */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={editing ? "accent" : "outline"}
          size="sm"
          onClick={() => setEditing((v) => !v)}
          aria-pressed={editing}
        >
          <Pencil aria-hidden="true" className="size-4" />
          {editing ? "Done editing" : "Edit session"}
        </Button>
        {editing ? <Badge variant="outline">Deletes are explicit — nothing is changed silently</Badge> : null}
      </div>
    </div>
  );
}
