"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Loader2,
  Play,
  Save,
  ArrowLeftRight,
  Trash2,
  Plus,
} from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import type { ProgrammeWithDays } from "@/lib/repositories/programme.repo";
import type { ExerciseRecord } from "@/core/types/exercise";
import type { PlannedExercise } from "@/core/validation/training";
import type { TrainingProfileRecord } from "@/core/types/training";
import { findSubstitutions, warmupGuidanceFor, cooldownGuidanceFor } from "@/modules/workout-engine";
import { patternLabel } from "@/components/exercises/pattern-label";
import { cn } from "@/lib/utils/cn";

/**
 * Workout preview (Phase 3) — everything about the session BEFORE it starts:
 * exercises with sets/rep targets/rest, warm-up + cool-down, per-exercise
 * controls (replace, remove, add, reorder, edit sets & reps) and an honest
 * recovery banner when adjustments apply.
 *
 * Data integrity: edits stay LOCAL to this preview. "Start workout" copies the
 * edited list into the session; "Save to programme" is an EXPLICIT action that
 * rewrites the day template. The original template is never modified silently.
 */

type LoadState = "loading" | "ready" | "missing" | "unavailable";

export function WorkoutDayPreview({ dayIndex }: { dayIndex: number }) {
  const mounted = useMounted();
  const router = useRouter();
  const [state, setState] = useState<LoadState>("loading");
  const [programme, setProgramme] = useState<ProgrammeWithDays | null>(null);
  const [catalogue, setCatalogue] = useState<ExerciseRecord[]>([]);
  const [training, setTraining] = useState<TrainingProfileRecord | null>(null);
  /** Local, preview-only edits of the prescription list. */
  const [prescriptions, setPrescriptions] = useState<PlannedExercise[]>([]);
  const [dirty, setDirty] = useState(false);
  const [substitutingFor, setSubstitutingFor] = useState<number | null>(null);
  const [addingExercise, setAddingExercise] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [savedToTemplate, setSavedToTemplate] = useState(false);
  const [recoveryNotes, setRecoveryNotes] = useState<string[]>([]);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) throw new Error("No profile");
    const activeProgramme = await repos.programmes.getActiveProgramme(profileId);
    if (!activeProgramme) throw new Error("No programme");
    const day = activeProgramme.days[dayIndex];
    if (!day) throw new Error("missing day");
    const catalogueList = await repos.exercises.list();
    const trainingProfile = await repos.training.get(profileId);
    setProgramme(activeProgramme);
    setCatalogue(catalogueList);
    setTraining(trainingProfile);
    setPrescriptions(day.prescriptions);
    setState("ready");
  }, [dayIndex]);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (error) {
        setState(error instanceof Error && error.message === "missing day" ? "missing" : "unavailable");
      }
    })();
  }, [mounted, load]);

  const exerciseById = useMemo(
    () => new Map(catalogue.map((e) => [e.id, e])),
    [catalogue],
  );

  const mutate = (next: PlannedExercise[]) => {
    setPrescriptions(next.map((p, i) => ({ ...p, orderIndex: i })));
    setDirty(true);
    setSavedToTemplate(false);
  };

  const move = (index: number, delta: number) => {
    const next = [...prescriptions];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    mutate(next);
  };

  const remove = (index: number) => mutate(prescriptions.filter((_, i) => i !== index));

  const substitute = (index: number, replacementId: string) => {
    const original = prescriptions[index]!;
    mutate(
      prescriptions.map((p, i) =>
        i === index
          ? {
              ...p,
              exerciseId: replacementId,
              notes: `Substituted for ${exerciseById.get(original.exerciseId)?.name ?? "previous exercise"} — see why in the suggestion list.`,
            }
          : p,
      ),
    );
    setSubstitutingFor(null);
  };

  const addExercise = (exerciseId: string) => {
    const ex = exerciseById.get(exerciseId);
    if (!ex) return;
    mutate([
      ...prescriptions,
      {
        exerciseId,
        orderIndex: prescriptions.length,
        targetSets: 3,
        targetReps: ex.category === "cardio" ? null : "8-12",
        targetRestSeconds: 90,
        targetRir: 2,
        loadGuidance: null,
        progressionRule: "double_progression",
        prescriptionType: ex.category === "cardio" ? "cardio" : "strength",
        slotPattern: ex.movementPattern,
        slotLabel: "Added by you",
        notes: null,
      },
    ]);
    setAddingExercise(false);
    setPickerQuery("");
  };

  const updateTargets = (index: number, patch: Partial<PlannedExercise>) =>
    mutate(prescriptions.map((p, i) => (i === index ? { ...p, ...patch } : p)));

  const substitutionContext = useMemo(() => {
    if (!training) return null;
    return {
      catalogue,
      training,
      experienceParams: {
        setsPrimary: 3,
        setsSecondary: 3,
        setsCore: 2,
        allowedDifficulty: new Set(["beginner", "intermediate", "advanced", null]) as ReadonlySet<
          "beginner" | "intermediate" | "advanced" | null
        >,
        plyometricsPerSession: 1,
        warmupMinutes: 5,
        cooldownMinutes: 3,
      },
      seed: "preview",
      usedExerciseIds: new Set(prescriptions.map((p) => p.exerciseId)),
      plyometricsUsed: { count: 0 },
    };
  }, [catalogue, training, prescriptions]);

  const startWorkout = async () => {
    setStarting(true);
    setStartError(null);
    try {
      const repos = await getClientRepos();
      const profileId = await repos.settings.getCurrentProfileId();
      if (!profileId) throw new Error("No profile found.");
      const { startSessionFromDay } = await import("@/modules/workout-engine");
      const result = await startSessionFromDay(repos, profileId, dayIndex, prescriptions);
      setRecoveryNotes(result.notes);
      router.push("/workouts/active");
    } catch (error) {
      setStartError(error instanceof Error ? error.message : "Could not start the workout.");
      setStarting(false);
    }
  };

  const saveToTemplate = async () => {
    try {
      const repos = await getClientRepos();
      if (!programme) return;
      await repos.programmes.updateDayPrescriptions(
        programme.plan.id,
        dayIndex,
        prescriptions,
      );
      setSavedToTemplate(true);
      setDirty(false);
    } catch (error) {
      setStartError(error instanceof Error ? error.message : "Could not save to the template.");
    }
  };

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading session preview">
        <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
        <div className="h-72 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (state === "missing" || !programme) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="No session here"
        description="This programme day does not exist. Open the programme from the Workouts tab."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/workouts">Back to programme</Link>
          </Button>
        }
      />
    );
  }

  if (state === "unavailable") {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Storage unavailable"
        description="IndexedDB is unavailable, so the session preview cannot be loaded."
      />
    );
  }

  const day = programme.days[dayIndex];
  if (!day) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="No session here"
        description="This programme day does not exist. Open the programme from the Workouts tab."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/workouts">Back to programme</Link>
          </Button>
        }
      />
    );
  }
  const pickerResults = catalogue
    .filter((e) => !e.isDeprecated && e.name.toLowerCase().includes(pickerQuery.trim().toLowerCase()))
    .slice(0, 12);

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
          <Link href="/workouts">
            <ArrowLeft aria-hidden="true" className="size-4" /> Programme
          </Link>
        </Button>
        <PageHeader
          eyebrow={`Session ${dayIndex + 1} of ${programme.days.length}`}
          title={day.day.name ?? "Workout"}
          description={`${day.day.focus} · est. ${day.estimatedMinutes ?? prescriptions.length * 8} min · ${prescriptions.reduce((s, p) => s + p.targetSets, 0)} sets`}
        />
      </div>

      {/* Bookends */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Warm-up</CardTitle>
            <CardDescription>{warmupGuidanceFor(day.day.focus ?? "strength")}</CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Cool-down (optional)</CardTitle>
            <CardDescription>{cooldownGuidanceFor(day.day.focus ?? "strength")}</CardDescription>
          </CardHeader>
        </Card>
      </div>

      {/* Exercise list */}
      <div className="space-y-3">
        {prescriptions.map((p, index) => {
          const ex = exerciseById.get(p.exerciseId);
          const muscleLine = [...ex!.primaryMuscles.slice(0, 2)].map((m) => m.replace(/_/g, " ")).join(", ");
          return (
            <Card key={`${p.exerciseId}:${index}`}>
              <CardContent className="space-y-3 pt-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{ex?.name ?? p.exerciseId}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {p.slotLabel ? `${p.slotLabel} · ` : ""}
                      {p.slotPattern ? `${patternLabel(p.slotPattern)} · ` : ""}
                      {muscleLine || ex?.bodyPart?.replace(/_/g, " ") || ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}>
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="Move down" disabled={index === prescriptions.length - 1} onClick={() => move(index, 1)}>
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="Remove exercise" onClick={() => remove(index)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <label className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Sets</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={p.targetSets}
                      onChange={(e) => updateTargets(index, { targetSets: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })}
                      aria-label={`Sets for ${ex?.name}`}
                      className="h-9 w-14 rounded-md border border-border bg-card px-2 text-sm"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Reps</span>
                    <input
                      type="text"
                      value={p.targetReps ?? "—"}
                      onChange={(e) => updateTargets(index, { targetReps: e.target.value || null })}
                      aria-label={`Rep target for ${ex?.name}`}
                      className="h-9 w-20 rounded-md border border-border bg-card px-2 text-sm"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Rest</span>
                    <select
                      value={p.targetRestSeconds}
                      onChange={(e) => updateTargets(index, { targetRestSeconds: Number(e.target.value) })}
                      aria-label={`Rest for ${ex?.name}`}
                      className="h-9 rounded-md border border-border bg-card px-2 text-sm"
                    >
                      {[30, 45, 60, 75, 90, 120, 150, 180].map((s) => (
                        <option key={s} value={s}>
                          {s}s
                        </option>
                      ))}
                    </select>
                  </label>
                  {p.loadGuidance ? <Badge variant="outline">{p.loadGuidance}</Badge> : null}
                  {p.targetRir !== null && p.targetRir !== undefined ? (
                    <Badge variant="accent">RIR {p.targetRir}</Badge>
                  ) : null}
                </div>

                {p.notes ? <p className="text-xs text-muted-foreground">{p.notes}</p> : null}

                {/* Substitution panel */}
                {substitutingFor === index ? (
                  <div className="rounded-md border border-border bg-secondary/40 p-3">
                    <p className="mb-2 text-xs font-medium">Why these suggestions</p>
                    {substitutionContext ? (
                      (() => {
                        const { candidates, explanation } = findSubstitutions(ex!, substitutionContext);
                        if (explanation) {
                          return <p className="text-xs text-muted-foreground">{explanation}</p>;
                        }
                        return (
                          <ul className="space-y-1.5">
                            {candidates.map((c) => (
                              <li key={c.exercise.id} className="flex items-center justify-between gap-2 text-sm">
                                <span>
                                  <span className="font-medium">{c.exercise.name}</span>{" "}
                                  <span className="text-xs text-muted-foreground">— {c.reason}</span>
                                </span>
                                <Button variant="outline" size="sm" onClick={() => substitute(index, c.exercise.id)}>
                                  Use
                                </Button>
                              </li>
                            ))}
                          </ul>
                        );
                      })()
                    ) : null}
                    <Button variant="ghost" size="sm" className="mt-2" onClick={() => setSubstitutingFor(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setSubstitutingFor(index)}>
                    <ArrowLeftRight aria-hidden="true" className="size-4" /> Replace exercise
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Add exercise */}
      {addingExercise ? (
        <Card>
          <CardContent className="space-y-3 pt-4">
            <input
              type="search"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              placeholder="Search the catalogue…"
              aria-label="Search exercises to add"
              className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
            />
            <ul className="space-y-1.5">
              {pickerResults.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {e.name}{" "}
                    <span className="text-xs text-muted-foreground">
                      {e.equipmentSlugs.length === 0 ? "bodyweight" : e.equipmentSlugs.join(", ")}
                    </span>
                  </span>
                  <Button variant="outline" size="sm" onClick={() => addExercise(e.id)}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
            <Button variant="ghost" size="sm" onClick={() => setAddingExercise(false)}>
              Cancel
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Button variant="outline" onClick={() => setAddingExercise(true)}>
          <Plus aria-hidden="true" className="size-4" /> Add an exercise
        </Button>
      )}

      {/* Recovery notes shown at start time */}
      {recoveryNotes.length > 0 ? (
        <Card>
          <CardContent className="pt-4 text-sm text-muted-foreground">
            {recoveryNotes.map((note, i) => (
              <p key={i}>{note}</p>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Sticky action bar */}
      <div className={cn("sticky bottom-16 z-10 -mx-4 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border")}>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void startWorkout()} disabled={starting || prescriptions.length === 0}>
            {starting ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Play aria-hidden="true" className="size-4" />}
            Start workout
          </Button>
          <Button variant="outline" onClick={() => void saveToTemplate()} disabled={!dirty}>
            <Save aria-hidden="true" className="size-4" />
            Save to programme
          </Button>
          {dirty && !savedToTemplate ? (
            <span className="text-xs text-muted-foreground">Edits apply to this session; saving to the programme is explicit.</span>
          ) : null}
          {savedToTemplate ? <Badge variant="accent">Saved to template</Badge> : null}
        </div>
        {startError ? (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {startError}
          </p>
        ) : null}
      </div>
    </div>
  );
}
