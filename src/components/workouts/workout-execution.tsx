"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  FastForward,
  Loader2,
  Pause,
  Play,
  Plus,
  SkipForward,
  Timer,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import { fireRestCues, primeRestCueAudio, type RestCueSettings } from "@/modules/notifications/rest-cues";
import {
  remainingRestSeconds,
  useWorkoutExecution,
} from "@/stores/workout-execution.store";
import { patternLabel } from "@/components/exercises/pattern-label";
import { cn } from "@/lib/utils/cn";
import type { ExerciseRecord } from "@/core/types/exercise";
import type { WorkoutSetRecord } from "@/core/types/workout";
import { SETTINGS_KEYS } from "@/core/types/settings";

/**
 * Workout execution (Phase 3) — the immersive, mobile-first logging interface.
 *
 * Durability: every logged set is written to IndexedDB immediately, and the
 * execution position + rest-timer deadline are persisted on every transition
 * — an accidental refresh, browser close or interruption resumes exactly
 * where the user was (Home + /workouts both surface the resume entry point).
 * The rest timer derives from an absolute wall-clock timestamp; navigating
 * within the app does not affect it.
 */

type LoadState = "loading" | "running" | "none" | "unavailable";

export function WorkoutExecution() {
  const mounted = useMounted();
  const router = useRouter();
  const store = useWorkoutExecution();
  const [state, setState] = useState<LoadState>("loading");
  const [catalogue, setCatalogue] = useState<Map<string, ExerciseRecord>>(new Map());
  const [mediaUrls, setMediaUrls] = useState<Map<string, string[]>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sessionNote, setSessionNote] = useState("");
  const [finished, setFinished] = useState<{
    durationMinutes: number;
    setsCompleted: number;
    setsPlanned: number;
    totalReps: number;
    totalVolumeKg: number;
    personalRecords: Array<{ exerciseId: string; type: string; value: number; unit: string; note: string | null }>;
    comparison: string | null;
  } | null>(null);
  const [prNames, setPrNames] = useState<Map<string, string>>(new Map());
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [, forceTick] = useState(0);
  const reposRef = useRef<Awaited<ReturnType<typeof getClientRepos>> | null>(null);

  // ---- Load + resume ----
  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    void (async () => {
      try {
        const repos = await getClientRepos();
        reposRef.current = repos;
        const profileId = await repos.settings.getCurrentProfileId();
        if (!profileId) throw new Error("No profile");
        const { getResumableSession } = await import("@/modules/workout-engine");
        const resumable = await getResumableSession(repos, profileId);
        if (cancelled) return;
        if (!resumable) {
          setState("none");
          return;
        }
        const graph = await repos.workouts.getFullSession(resumable.sessionId);
        if (!graph) {
          setState("none");
          return;
        }
        const catalogueList = await repos.exercises.list();
        setCatalogue(new Map(catalogueList.map((e) => [e.id, e])));
        // Warm the media cache for the current exercise's images (lazy, Phase 2A workflow).
        const mediaMap = new Map<string, string[]>();
        for (const ex of graph.exercises) {
          const media = await repos.exercises.listMedia(ex.exerciseId);
          mediaMap.set(ex.exerciseId, media.filter((m) => m.kind === "image").map((m) => m.remoteUrl));
        }
        setMediaUrls(mediaMap);
        const { ensureExerciseMediaCached } = await import("@/lib/cache/media-cache");
        const first = graph.exercises[graph.exercises.length > 0 ? Math.min(resumable.state?.currentExerciseIndex ?? 0, graph.exercises.length - 1) : 0];
        if (first) void ensureExerciseMediaCached(repos, first.exerciseId);

        const persisted = resumable.state;
        store.hydrate({
          sessionId: graph.session.id,
          sessionName: graph.session.name,
          exercises: graph.exercises,
          setsByExercise: graph.setsByExercise,
          currentExerciseIndex: Math.min(persisted?.currentExerciseIndex ?? 0, Math.max(0, graph.exercises.length - 1)),
          currentSetIndex: persisted?.currentSetIndex ?? 0,
          restEndsAt: persisted?.restEndsAt ? new Date(persisted.restEndsAt).getTime() : null,
          restDurationSeconds: persisted?.restDurationSeconds ?? null,
          elapsedBeforePauseMs: persisted?.elapsedBeforePauseMs ?? 0,
          lastResumeAt: persisted?.lastResumeAt ? new Date(persisted.lastResumeAt).getTime() : Date.now(),
        });
        setState("running");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load the session.");
          setState("unavailable");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once on mount
  }, [mounted]);

  // ---- Persist position on every transition ----
  const persistPosition = useCallback(async () => {
    const repos = reposRef.current;
    const s = useWorkoutExecution.getState();
    if (!repos || !s.sessionId) return;
    await repos.settings.set(SETTINGS_KEYS.activeWorkoutState, {
      sessionId: s.sessionId,
      currentExerciseIndex: s.currentExerciseIndex,
      currentSetIndex: s.currentSetIndex,
      restEndsAt: s.restEndsAt !== null ? new Date(s.restEndsAt).toISOString() : null,
      restDurationSeconds: s.restDurationSeconds,
      elapsedBeforePauseMs: s.elapsedBeforePauseMs,
      lastResumeAt: s.lastResumeAt ? new Date(s.lastResumeAt).toISOString() : null,
      updatedAt: new Date().toISOString(),
    });
  }, []);

  // ---- Rest timer tick (display only — deadline is the source of truth) ----
  useEffect(() => {
    if (store.restEndsAt === null) return;
    let cueFired = false;
    const timer = setInterval(() => {
      forceTick((n) => n + 1);
      // Fire the (optional, user-enabled) rest-end cue exactly once when the
      // deadline passes. Skipping the rest unmounts this effect first, so a
      // skipped rest never beeps.
      if (!cueFired && remainingRestSeconds(store.restEndsAt) === 0) {
        cueFired = true;
        void (async () => {
          try {
            const repos = await getClientRepos();
            const cues = await repos.settings.get("workout.restCues" as never);
            fireRestCues(cues as RestCueSettings | null);
          } catch (err) {
            console.error("[forme] rest cue failed:", err);
          }
        })();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [store.restEndsAt]);

  const current = store.exercises[store.currentExerciseIndex];
  const currentExercise = current ? catalogue.get(current.exerciseId) : undefined;
  const loggedSets = useMemo(
    () => (current ? (store.setsByExercise.get(current.id) ?? []) : []),
    [current, store.setsByExercise],
  );
  const restRemaining = remainingRestSeconds(store.restEndsAt);

  const prevPerformance = useMemo(() => {
    if (loggedSets.length === 0) return null;
    const best = loggedSets.reduce<WorkoutSetRecord | null>(
      (best, s) => ((s.weightKg ?? 0) > (best?.weightKg ?? 0) ? s : best),
      null,
    );
    if (best && (best.weightKg ?? 0) > 0) {
      return `Last set: ${best.reps} reps @ ${best.weightKg} kg`;
    }
    const maxReps = loggedSets.reduce((m, s) => Math.max(m, s.reps ?? 0), 0);
    if (maxReps > 0) return `Last set: ${maxReps} reps (bodyweight)`;
    const duration = loggedSets.reduce((m, s) => Math.max(m, s.durationSeconds ?? 0), 0);
    if (duration > 0) return `Last set: ${duration} s`;
    return null;
  }, [loggedSets]);

  // ---- Draft inputs for the current set ----
  const [reps, setReps] = useState<string>("");
  const [weight, setWeight] = useState<string>("");
  const [rir, setRir] = useState<string>("");
  const [duration, setDuration] = useState<string>("");
  const [distance, setDistance] = useState<string>("");

  const isTimed = (currentExercise?.category === "cardio" || (current?.targetReps ?? "").includes("s")) && currentExercise?.category !== "strength";

  useEffect(() => {
    // Reset drafts when the exercise changes (synchronising local inputs with
    // the current exercise — the documented exception to set-state-in-effect).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- input reset tied to exercise switch
    setReps("");
    setWeight("");
    setRir("");
    setDuration("");
    setDistance("");
  }, [store.currentExerciseIndex]);

  const completeSet = async () => {
    if (!current || !reposRef.current) return;
    setSaving(true);
    try {
      const repos = reposRef.current;
      const parsedReps = isTimed ? null : reps.trim() === "" ? null : Number(reps);
      const parsedWeight = weight.trim() === "" ? null : Number(weight);
      const parsedRir = rir.trim() === "" ? null : Number(rir);
      const parsedDuration = duration.trim() === "" ? null : Number(duration);
      const parsedDistance = distance.trim() === "" ? null : Number(distance);
      if (!isTimed && parsedReps === null) {
        setError("Enter the reps you completed (or skip the set).");
        setSaving(false);
        return;
      }
      const setRow = await repos.workouts.addSet({
        sessionExerciseId: current.id,
        setIndex: loggedSets.length,
        weightKg: parsedWeight,
        reps: parsedReps,
        rir: parsedRir,
        durationSeconds: parsedDuration,
        distanceMeters: parsedDistance,
      });
      store.recordSet(current.id, setRow);
      // Rest timer starts from the PRESCRIBED rest (skippable). The tap is a
      // user gesture — prime the audio context so the cue can play later.
      primeRestCueAudio();
      const restSeconds = current.targetRestSeconds ?? 60;
      store.nextSet();
      store.startRest(restSeconds);
      setError(null);
      await persistPosition();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log the set.");
    } finally {
      setSaving(false);
    }
  };

  const skipSet = async () => {
    store.nextSet();
    await persistPosition();
  };

  const skipExercise = async () => {
    if (store.currentExerciseIndex < store.exercises.length - 1) {
      store.goToExercise(store.currentExerciseIndex + 1);
      await persistPosition();
    }
  };

  const previousExercise = async () => {
    if (store.currentExerciseIndex > 0) {
      store.goToExercise(store.currentExerciseIndex - 1);
      await persistPosition();
    }
  };

  const finishWorkout = async () => {
    if (!reposRef.current || !store.sessionId) return;
    setSaving(true);
    try {
      const repos = reposRef.current;
      const { completeSession } = await import("@/modules/workout-engine");
      const summary = await completeSession(repos, store.sessionId, {
        notes: sessionNote.trim().length > 0 ? sessionNote.trim() : null,
      });
      // Resolve PR exercise names for the summary (local catalogue — offline-safe).
      const names = new Map<string, string>();
      for (const pr of summary.personalRecords) {
        names.set(`${pr.type}:${pr.value}`, catalogue.get(pr.exerciseId)?.name ?? pr.exerciseId);
      }
      setPrNames(names);
      // Inline summary — completing a session must never require navigation
      // (works fully offline; the history page is one tap away).
      setFinished({
        durationMinutes: summary.durationMinutes,
        setsCompleted: summary.setsCompleted,
        setsPlanned: summary.setsPlanned,
        totalReps: summary.totalReps,
        totalVolumeKg: summary.totalVolumeKg,
        personalRecords: summary.personalRecords,
        comparison: summary.comparison,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish the session.");
      setSaving(false);
    }
  };

  const pauseWorkout = async () => {
    store.pause();
    await persistPosition();
    router.push("/");
  };

  // ---- Render ----
  if (!mounted || state === "loading") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-5 animate-spin" />
        <span className="sr-only">Loading workout</span>
      </div>
    );
  }

  if (state === "none") {
    return (
      <div className="space-y-6">
        <PageHeaderInline title="No active workout" />
        <Card>
          <CardContent className="flex flex-col items-start gap-3 pt-5">
            <p className="text-sm text-muted-foreground">
              There is no workout in progress. Open your next session from the programme to start
              one — or resume it from Home if it was interrupted.
            </p>
            <Button asChild>
              <Link href="/workouts">Open programme</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="space-y-6 pb-16">
        <Card className="border-accent">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Trophy aria-hidden="true" className="size-5 text-accent" /> Session saved
            </CardTitle>
            <CardDescription>
              {finished.setsCompleted} of {finished.setsPlanned} sets · {finished.totalReps} reps
              {finished.totalVolumeKg > 0 ? ` · ${Math.round(finished.totalVolumeKg).toLocaleString("en")} kg volume` : ""} ·{" "}
              {finished.durationMinutes} min
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {finished.personalRecords.length > 0 ? (
              <div
                className="space-y-1 rounded-lg border border-accent bg-accent-soft p-3"
                role="status"
                aria-live="polite"
              >
                <p className="flex items-center gap-2 font-medium">
                  <Trophy aria-hidden="true" className="size-4 text-accent" />
                  New personal record{finished.personalRecords.length === 1 ? "" : "s"} — well earned
                </p>
                {finished.personalRecords.map((pr, i) => (
                  <p key={i} className="text-muted-foreground">
                    {prNames.get(`${pr.type}:${pr.value}`) ?? pr.exerciseId} — {pr.note ?? pr.type} ({pr.value} {pr.unit})
                  </p>
                ))}
              </div>
            ) : null}
            {finished.comparison ? <p className="text-muted-foreground">{finished.comparison}</p> : null}
            <div className="flex flex-wrap gap-2 pt-1">
              {/* Full-document navigation ON PURPOSE: the service worker can
                  serve cached documents offline, while router.push needs an
                  RSC fetch that fails without network. */}
              {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- offline-safe document navigation */}
              <Button onClick={() => window.location.assign("/workouts/history")}>
                View history
              </Button>
              {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- offline-safe document navigation */}
              <Button variant="outline" onClick={() => window.location.assign("/")}>
                Back to home
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Completed sessions are stored locally and preserved — review them any time in History.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (state === "unavailable" || !current) {
    return (
      <div className="space-y-6">
        <Card>
          <CardContent className="pt-5 text-sm text-destructive" role="alert">
            {error ?? "The session could not be loaded."}
          </CardContent>
        </Card>
        <Button asChild variant="outline">
          <Link href="/workouts">Back to programme</Link>
        </Button>
      </div>
    );
  }

  const targetSets = current.targetSets ?? 3;
  const targetReps = current.targetReps;
  const media = mediaUrls.get(current.exerciseId) ?? [];

  return (
    <div className="space-y-5 pb-32">
      {/* Header: session + progress + pause */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-widest text-accent">{store.sessionName}</p>
          <p className="truncate text-sm text-muted-foreground">
            Exercise {store.currentExerciseIndex + 1} of {store.exercises.length} · {loggedSets.length}/{targetSets} sets logged
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void pauseWorkout()}>
          <Pause aria-hidden="true" className="size-4" /> Pause
        </Button>
      </div>

      {/* Exercise quick nav */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {store.exercises.map((ex, index) => {
          const done = (store.setsByExercise.get(ex.id) ?? []).length >= (ex.targetSets ?? 3);
          return (
            <button
              key={ex.id}
              type="button"
              onClick={() => {
                store.goToExercise(index);
                void persistPosition();
              }}
              aria-label={`Go to exercise ${index + 1}`}
              aria-current={index === store.currentExerciseIndex ? "step" : undefined}
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                index === store.currentExerciseIndex
                  ? "border-accent bg-accent text-accent-foreground"
                  : done
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border text-muted-foreground",
              )}
            >
              {done ? <CheckCircle2 aria-hidden="true" className="size-4" /> : index + 1}
            </button>
          );
        })}
      </div>

      {/* Current exercise card */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg leading-snug">{currentExercise?.name ?? current.exerciseId}</CardTitle>
          <p className="text-xs text-muted-foreground">
            {current.slotLabel ? `${current.slotLabel} · ` : ""}
            {current.slotPattern ? `${patternLabel(current.slotPattern)} · ` : ""}
            Target: {targetSets} sets × {targetReps ?? "—"} · rest {current.targetRestSeconds ?? 60}s
            {currentExercise?.primaryMuscles.length
              ? ` · ${currentExercise.primaryMuscles.slice(0, 2).map((m) => m.replace(/_/g, " ")).join(", ")}`
              : ""}
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          {media.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {media.slice(0, 2).map((url) => (
                // eslint-disable-next-line @next/next/no-img-element -- raw asset served by the SW media cache
                <img
                  key={url}
                  src={url}
                  alt={`${currentExercise?.name ?? "Exercise"} demonstration`}
                  loading="lazy"
                  className="aspect-[4/3] w-full rounded-lg border border-border bg-muted object-contain"
                />
              ))}
            </div>
          ) : (
            <div className="flex aspect-[6/1] items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-xs text-muted-foreground">
              No image for this exercise
            </div>
          )}

          {currentExercise?.instructions && currentExercise.instructions.length > 0 ? (
            <div>
              <button
                type="button"
                onClick={() => setInstructionsOpen((v) => !v)}
                aria-expanded={instructionsOpen}
                className="flex items-center gap-1.5 text-sm font-medium text-accent"
              >
                Instructions <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", instructionsOpen && "rotate-180")} />
              </button>
              {instructionsOpen ? (
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
                  {currentExercise.instructions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Rest timer banner */}
      {restRemaining !== null ? (
        <Card className="border-accent bg-accent-soft">
          <CardContent className="flex items-center justify-between gap-3 py-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Timer aria-hidden="true" className="size-4" /> Rest: {restRemaining}s
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => store.startRest((store.restDurationSeconds ?? 60) + 30)}>
                <Plus aria-hidden="true" className="size-3.5" /> 30s
              </Button>
              <Button variant="ghost" size="sm" onClick={() => store.stopRest()}>
                <FastForward aria-hidden="true" className="size-3.5" /> Skip
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Set logging */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Set {loggedSets.length + 1} {loggedSets.length >= targetSets ? "(extra set)" : ""}
          </CardTitle>
          {prevPerformance ? <p className="text-xs text-muted-foreground">{prevPerformance}</p> : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {isTimed ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Duration (min)</span>
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-base"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Distance (m, optional)</span>
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={distance}
                  onChange={(e) => setDistance(e.target.value)}
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-base"
                />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Reps</span>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-base"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Load (kg)</span>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  inputMode="decimal"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="bodyweight"
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-base placeholder:text-muted-foreground"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">RIR (0–5)</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  inputMode="numeric"
                  value={rir}
                  onChange={(e) => setRir(e.target.value)}
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-base"
                />
              </label>
            </div>
          )}

          {/* Logged sets list */}
          {loggedSets.length > 0 ? (
            <ul className="space-y-1 text-sm text-muted-foreground">
              {loggedSets.map((s, i) => (
                <li key={s.id} className="flex items-center justify-between rounded-md bg-secondary/50 px-3 py-1.5">
                  <span>
                    Set {i + 1}:{" "}
                    {s.reps !== null
                      ? `${s.reps} reps${(s.weightKg ?? 0) > 0 ? ` @ ${s.weightKg} kg` : ""}`
                      : `${s.durationSeconds ?? 0}s${s.distanceMeters ? ` · ${s.distanceMeters} m` : ""}`}
                    {s.rir !== null ? ` · RIR ${s.rir}` : ""}
                  </span>
                  <button
                    type="button"
                    aria-label="Delete set"
                    className="text-xs text-muted-foreground hover:text-destructive"
                    onClick={async () => {
                      await reposRef.current!.workouts.deleteSet(s.id);
                      store.removeSetRow(s.id);
                    }}
                  >
                    edit: delete
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button onClick={() => void completeSet()} disabled={saving} className="min-h-12 flex-1">
              {saving ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <CheckCircle2 aria-hidden="true" className="size-5" />}
              Complete set
            </Button>
            <Button variant="ghost" onClick={() => void skipSet()} className="min-h-12">
              <SkipForward aria-hidden="true" className="size-4" /> Skip set
            </Button>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Bottom actions */}
      <div className={cn("fixed inset-x-0 bottom-16 z-10 border-t border-border bg-background/95 px-4 py-3 backdrop-blur")}>
        <div className="mx-auto flex max-w-xl flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => void previousExercise()} disabled={store.currentExerciseIndex === 0}>
            <ArrowLeft aria-hidden="true" className="size-4" /> Prev
          </Button>
          {store.currentExerciseIndex < store.exercises.length - 1 ? (
            <Button variant="ghost" onClick={() => void skipExercise()}>
              Skip exercise
            </Button>
          ) : null}
          <Button className="ml-auto" onClick={() => void finishWorkout()} disabled={saving}>
            <Play aria-hidden="true" className="size-4" /> Finish workout
          </Button>
        </div>

        {/* Optional session note — stored with the session, shown in history */}
        <div className="pt-2">
          <label htmlFor="session-note" className="text-sm font-medium">
            Session note (optional)
          </label>
          <textarea
            id="session-note"
            value={sessionNote}
            onChange={(e) => setSessionNote(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="How did it feel? Anything to remember for next time?"
            className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
      </div>
    </div>
  );
}

function PageHeaderInline({ title }: { title: string }) {
  return (
    <h1 className="pt-2 font-display text-2xl font-semibold tracking-tight">{title}</h1>
  );
}
