"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CircleAlert, Loader2, Save } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CANONICAL_EQUIPMENT, equipmentLabel } from "@/core/domain/equipment-taxonomy";
import { TRAINING_GOALS, type TrainingGoal, type TrainingProfileRecord } from "@/core/types/training";
import type { MovementPattern } from "@/core/types/exercise";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import { cn } from "@/lib/utils/cn";
import { TrainingProfileFields } from "@/components/profile/training-profile-fields";

/**
 * Editable training profile (Phase 2B/3): goals, experience, equipment
 * inventory, schedule and restrictions. Everything here influences FUTURE
 * programme generation only — completed workouts are never rewritten. Changes
 * are saved explicitly with one tap.
 */

const GOAL_LABELS: Record<TrainingGoal, string> = {
  fat_loss: "Fat loss",
  muscle_gain: "Muscle gain",
  strength: "Strength",
  endurance: "Endurance",
  mobility: "Mobility & flexibility",
  general: "General fitness",
};

const AVOIDABLE: Array<[MovementPattern, string]> = [
  ["squat", "Squatting"],
  ["hinge", "Hip hinges"],
  ["lunge", "Lunges"],
  ["horizontal_push", "Horizontal pushes"],
  ["vertical_push", "Overhead work"],
  ["horizontal_pull", "Rows"],
  ["vertical_pull", "Pull-ups"],
  ["carry", "Loaded carries"],
];

export function TrainingProfileEditor() {
  const mounted = useMounted();
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [record, setRecord] = useState<TrainingProfileRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setState("unavailable");
      return;
    }
    const training = await repos.training.get(profileId);
    setRecord(training);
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

  const update = (patch: Partial<TrainingProfileRecord>) => {
    setSavedAt(null);
    setRecord((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  const save = async () => {
    if (!record) return;
    setSaving(true);
    setError(null);
    try {
      const repos = await getClientRepos();
      await repos.training.upsert(record.profileId, {
        primaryGoal: record.primaryGoal,
        secondaryGoals: record.secondaryGoals,
        experience: record.experience,
        equipmentIds: record.equipmentIds,
        daysPerWeek: record.daysPerWeek,
        sessionDurationMinutes: record.sessionDurationMinutes,
        preferredDays: record.preferredDays,
        environment: record.environment,
        avoidPatterns: record.avoidPatterns,
        avoidExerciseIds: record.avoidExerciseIds,
        limitationNote: record.limitationNote,
        dislikedExerciseIds: record.dislikedExerciseIds,
        preferredExerciseIds: record.preferredExerciseIds,
      });
      setSavedAt(new Date().toLocaleTimeString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the training profile.");
    } finally {
      setSaving(false);
    }
  };

  if (!mounted || state === "loading") {
    return (
      <Card aria-busy="true">
        <CardContent className="pt-5">
          <div className="h-24 animate-pulse rounded-lg bg-muted" />
        </CardContent>
      </Card>
    );
  }

  if (state === "unavailable" || !record) {
    return (
      <Card className="border-dashed">
        <CardHeader>
          <CardTitle className="text-base">Training profile</CardTitle>
          <CardDescription>
            No training profile yet — it is created during{" "}
            <Link href="/onboarding" className="text-accent hover:underline">
              onboarding
            </Link>
            . It drives programme generation: goals, experience, equipment, schedule and
            restrictions.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Training profile</CardTitle>
        <CardDescription>
          Drives future programme generation. Completed workouts are never rewritten.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Goals */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Primary goal</legend>
          <div className="flex flex-wrap gap-2">
            {TRAINING_GOALS.map((goal) => (
              <button
                key={goal}
                type="button"
                aria-pressed={record.primaryGoal === goal}
                onClick={() => update({ primaryGoal: goal })}
                className={cn(
                  "min-h-11 cursor-pointer rounded-md border px-4 text-sm font-medium transition-colors",
                  record.primaryGoal === goal ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                )}
              >
                {GOAL_LABELS[goal]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Experience</legend>
          <div className="flex flex-wrap gap-2">
            {(["beginner", "intermediate", "advanced"] as const).map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={record.experience === level}
                onClick={() => update({ experience: level })}
                className={cn(
                  "min-h-11 cursor-pointer rounded-md border px-4 text-sm font-medium capitalize transition-colors",
                  record.experience === level ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                )}
              >
                {level}
              </button>
            ))}
          </div>
        </fieldset>

        {/* Equipment inventory */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Equipment inventory</legend>
          <div className="flex flex-wrap gap-2">
            {CANONICAL_EQUIPMENT.filter((e) => e.id !== "eq:bodyweight").map((eq) => (
              <button
                key={eq.id}
                type="button"
                aria-pressed={record.equipmentIds.includes(eq.id)}
                onClick={() => update({ equipmentIds: toggle(record.equipmentIds, eq.id) })}
                className={cn(
                  "min-h-11 cursor-pointer rounded-md border px-3 text-sm transition-colors",
                  record.equipmentIds.includes(eq.id) ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                )}
              >
                {eq.name}
              </button>
            ))}
          </div>
          {record.equipmentIds.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Available: bodyweight + {record.equipmentIds.map((id) => equipmentLabel(id)).join(", ")}
            </p>
          ) : null}
        </fieldset>

        {/* Schedule */}
        <TrainingProfileFields
          daysPerWeek={record.daysPerWeek}
          setDaysPerWeek={(n) => update({ daysPerWeek: n })}
          sessionDurationMinutes={record.sessionDurationMinutes}
          setSessionDurationMinutes={(n) => update({ sessionDurationMinutes: n })}
          preferredDays={record.preferredDays}
          setPreferredDays={(days) => update({ preferredDays: days })}
          environment={record.environment}
          setEnvironment={(env) => update({ environment: env })}
        />

        {/* Restrictions */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Movement patterns to avoid</legend>
          <div className="flex flex-wrap gap-2">
            {AVOIDABLE.map(([pattern, label]) => (
              <button
                key={pattern}
                type="button"
                aria-pressed={record.avoidPatterns.includes(pattern)}
                onClick={() => update({ avoidPatterns: toggle(record.avoidPatterns, pattern) })}
                className={cn(
                  "min-h-10 cursor-pointer rounded-full border px-4 text-sm transition-colors",
                  record.avoidPatterns.includes(pattern) ? "border-destructive/50 bg-destructive/10" : "border-border hover:bg-secondary",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label htmlFor="edit-limitations" className="text-sm font-medium">
            Injuries or limitations (free text, never interpreted medically)
          </label>
          <textarea
            id="edit-limitations"
            value={record.limitationNote ?? ""}
            onChange={(e) => update({ limitationNote: e.target.value || null })}
            rows={2}
            maxLength={1000}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Save aria-hidden="true" className="size-4" />}
            Save changes
          </Button>
          {savedAt ? (
            <Badge variant="accent">Saved at {savedAt}</Badge>
          ) : (
            <span className="text-xs text-muted-foreground">
              Changes apply the next time a programme is generated.
            </span>
          )}
        </div>
        {error ? (
          <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
            <CircleAlert aria-hidden="true" className="size-4" /> {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
