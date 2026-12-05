"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, CircleAlert, Loader2, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatUtcOffset } from "@/core/domain/day";
import { APP_NAME } from "@/core/constants/app";
import { CANONICAL_EQUIPMENT } from "@/core/domain/equipment-taxonomy";

import type { TrainingGoal } from "@/core/types/training";
import type { DataError } from "@/lib/db/errors";
import { useOnboardingStore, ONBOARDING_STEPS, type OnboardingStep } from "@/stores/onboarding.store";
import { useMounted } from "@/hooks/use-mounted";
import { cn } from "@/lib/utils/cn";
import { TrainingProfileFields } from "@/components/profile/training-profile-fields";

/**
 * Onboarding (Phase 3): creates the local profile through the idempotent
 * `ensureOnboardedProfile` service (creation + completion in ONE transaction —
 * retries never duplicate), then collects the TRAINING profile (goals,
 * experience, equipment, schedule, restrictions) which drives programme
 * generation. Everything is local, offline and editable later in /profile.
 */

type SaveState = "idle" | "saving" | "saved" | "error";

const GOAL_LABELS: Record<TrainingGoal, string> = {
  fat_loss: "Fat loss",
  muscle_gain: "Muscle gain",
  strength: "Strength",
  endurance: "Endurance",
  mobility: "Mobility & flexibility",
  general: "General fitness",
};

const STEP_LABELS: Record<OnboardingStep, string> = {
  welcome: "Welcome",
  profile: "Profile",
  goals: "Goals",
  equipment: "Equipment",
  schedule: "Schedule",
  restrictions: "Restrictions",
  done: "Done",
};

const VISIBLE_STEPS: OnboardingStep[] = ["welcome", "profile", "goals", "equipment", "schedule", "restrictions", "done"];

export default function OnboardingPage() {
  const mounted = useMounted();
  const router = useRouter();
  const { currentStep, started, setStep, start } = useOnboardingStore();

  const [name, setName] = useState("");
  const [unitSystem, setUnitSystem] = useState<"metric" | "imperial">("metric");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);

  // Training-profile step state (defaults match the validation schema).
  const [primaryGoal, setPrimaryGoal] = useState<TrainingGoal>("general");
  const [secondaryGoals, setSecondaryGoals] = useState<TrainingGoal[]>([]);
  const [experience, setExperience] = useState<"beginner" | "intermediate" | "advanced">("beginner");
  const [equipmentIds, setEquipmentIds] = useState<string[]>([]);
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState(45);
  const [preferredDays, setPreferredDays] = useState<number[]>([1, 3, 5]);
  const [environment, setEnvironment] = useState<"home" | "gym" | "outdoor" | "mixed" | "travel">("home");
  const [avoidPatterns, setAvoidPatterns] = useState<string[]>([]);
  const [limitationNote, setLimitationNote] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  useEffect(() => {
    if (mounted && !started) start();
  }, [mounted, started, start]);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    void (async () => {
      try {
        const { createFormeRepositories } = await import("@/lib/repositories");
        const { getDb } = await import("@/lib/db/dexie");
        const repos = createFormeRepositories(getDb());
        const at = await repos.settings.getOnboardingCompletedAt();
        if (!cancelled && at) setAlreadyCompleted(true);
      } catch (err) {
        // storage unavailable — allow the wizard; save will surface the error
        console.error("[forme] onboarding completion probe failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mounted]);

  const saveProfile = async (): Promise<boolean> => {
    setSaveState("saving");
    setErrorMessage(null);
    try {
      const { createFormeRepositories } = await import("@/lib/repositories");
      const { getDb } = await import("@/lib/db/dexie");
      const repos = createFormeRepositories(getDb());
      const { ensureOnboardedProfile } = await import("@/modules/profile/onboarding-service");
      await ensureOnboardedProfile(repos, {
        name: name.trim(),
        unitSystem,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
      });
      setSaveState("saved");
      return true;
    } catch (error) {
      const dataError = error as DataError;
      setSaveState("error");
      setErrorMessage(
        dataError?.details
          ? `Profile could not be saved: ${String(dataError.details)}`
          : "Profile could not be saved. Check that browser storage (IndexedDB) is enabled and try again.",
      );
      return false;
    }
  };

  const saveTrainingProfile = async (): Promise<boolean> => {
    try {
      const { createFormeRepositories } = await import("@/lib/repositories");
      const { getDb } = await import("@/lib/db/dexie");
      const repos = createFormeRepositories(getDb());
      const profileId = await repos.settings.getCurrentProfileId();
      if (!profileId) throw new Error("No profile — go back to the profile step.");
      await repos.training.upsert(profileId, {
        primaryGoal,
        secondaryGoals,
        experience,
        equipmentIds,
        daysPerWeek,
        sessionDurationMinutes,
        preferredDays,
        environment,
        avoidPatterns: avoidPatterns as never,
        avoidExerciseIds: [],
        limitationNote: limitationNote.trim() || null,
        dislikedExerciseIds: [],
        preferredExerciseIds: [],
      });
      return true;
    } catch (error) {
      setSaveState("error");
      setErrorMessage(
        error instanceof Error ? error.message : "Training profile could not be saved.",
      );
      return false;
    }
  };

  const generateFirstProgramme = async () => {
    setGenerating(true);
    setGenerateError(null);
    try {
      const { createFormeRepositories } = await import("@/lib/repositories");
      const { getDb } = await import("@/lib/db/dexie");
      const repos = createFormeRepositories(getDb());
      const profileId = await repos.settings.getCurrentProfileId();
      if (!profileId) throw new Error("No profile found.");
      const { generateAndActivateProgramme } = await import("@/modules/workout-engine");
      await generateAndActivateProgramme(repos, profileId, {
        changeReason: "onboarding",
      });
      router.push("/workouts");
    } catch (error) {
      setGenerateError(
        error instanceof Error
          ? error.message
          : "Programme generation failed. You can generate it later from the Workouts tab.",
      );
    } finally {
      setGenerating(false);
    }
  };

  if (!mounted) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-5 animate-spin" />
        <span className="sr-only">Loading onboarding</span>
      </div>
    );
  }

  if (alreadyCompleted) {
    return (
      <div className="space-y-8">
        <PageHeader
          eyebrow="Setup"
          title="You are already set up"
          description="A local profile exists on this device. You can review it in Profile, or adjust preferences in Settings."
        />
        <Card>
          <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row">
            <Button asChild>
              <Link href="/profile">Open profile</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/workouts">Open workouts</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const stepIndex = ONBOARDING_STEPS.indexOf(currentStep as OnboardingStep);

  const toggle = <T,>(list: T[], value: T, setter: (next: T[]) => void) =>
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  return (
    <div className="space-y-8">
      {/* Progress indicator */}
      <nav aria-label="Onboarding progress">
        <ol className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {VISIBLE_STEPS.map((label, index) => (
            <li key={label} className="flex items-center gap-2">
              <span
                aria-current={index === stepIndex ? "step" : undefined}
                className={cn(
                  "flex size-6 items-center justify-center rounded-full border text-[11px] font-semibold",
                  index <= stepIndex
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border text-muted-foreground",
                )}
              >
                {index + 1}
              </span>
              <span className={cn("hidden sm:inline", index === stepIndex ? "font-medium text-foreground" : undefined)}>
                {STEP_LABELS[label]}
              </span>
              {index < VISIBLE_STEPS.length - 1 ? <span aria-hidden="true" className="mx-1 h-px w-4 bg-border" /> : null}
            </li>
          ))}
        </ol>
      </nav>

      {currentStep === "welcome" ? (
        <section className="space-y-6">
          <PageHeader
            eyebrow={`Welcome to ${APP_NAME}`}
            title="Let us set up your training."
            description="A few quick steps, entirely on this device: your profile, your goals, the equipment you actually have, and how often you want to train. No account, no email, no server."
          />
          <Card>
            <CardHeader>
              <CardTitle className="text-base">What happens now</CardTitle>
              <CardDescription>
                Everything you enter is written to this browser&apos;s local database and never
                leaves the device. Every step is editable later — nothing here is permanent.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={() => setStep("profile")}>
                Continue <ArrowRight aria-hidden="true" />
              </Button>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {currentStep === "profile" ? (
        <section className="space-y-6">
          <PageHeader
            eyebrow="Your profile"
            title="Who is training today?"
            description="A display name and unit system are all FORME needs to start."
          />
          <Card>
            <CardContent className="space-y-5 pt-5">
              <div className="space-y-1.5">
                <label htmlFor="profile-name" className="text-sm font-medium">
                  Display name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Alex"
                  maxLength={80}
                  autoComplete="name"
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Units</legend>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "metric", label: "Metric", hint: "kg · cm · ml" },
                      { value: "imperial", label: "Imperial", hint: "lb · in · fl oz" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={unitSystem === option.value}
                      onClick={() => setUnitSystem(option.value)}
                      className={cn(
                        "flex min-h-16 cursor-pointer flex-col items-start justify-center rounded-md border px-4 py-2 text-left transition-colors",
                        unitSystem === option.value
                          ? "border-accent bg-accent-soft"
                          : "border-border hover:bg-secondary",
                      )}
                    >
                      <span className="text-sm font-medium">{option.label}</span>
                      <span className="text-xs text-muted-foreground">{option.hint}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
              <p className="text-xs text-muted-foreground">
                This device timezone: {Intl.DateTimeFormat().resolvedOptions().timeZone} (
                {formatUtcOffset(-new Date().getTimezoneOffset())}) — stored so your training days
                stay consistent when you travel.
              </p>
              {errorMessage ? (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {errorMessage}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={async () => {
                    const ok = await saveProfile();
                    if (ok) setStep("goals");
                  }}
                  disabled={saveState === "saving" || name.trim().length === 0}
                >
                  {saveState === "saving" ? (
                    <>
                      <Loader2 aria-hidden="true" className="animate-spin" /> Saving…
                    </>
                  ) : (
                    "Create profile"
                  )}
                </Button>
                <Button variant="ghost" onClick={() => setStep("welcome")}>
                  Back
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {currentStep === "goals" ? (
        <section className="space-y-6">
          <PageHeader
            eyebrow="Goals"
            title="What are you training for?"
            description="One primary goal drives your programme; optional secondary goals fine-tune it."
          />
          <Card>
            <CardContent className="space-y-6 pt-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Primary goal</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {(Object.keys(GOAL_LABELS) as TrainingGoal[]).map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      aria-pressed={primaryGoal === goal}
                      onClick={() => setPrimaryGoal(goal)}
                      className={cn(
                        "min-h-14 cursor-pointer rounded-md border px-3 py-2 text-left text-sm font-medium transition-colors",
                        primaryGoal === goal ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                      )}
                    >
                      {GOAL_LABELS[goal]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Also important (optional)</legend>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(GOAL_LABELS) as TrainingGoal[])
                    .filter((g) => g !== primaryGoal)
                    .map((goal) => (
                      <button
                        key={goal}
                        type="button"
                        aria-pressed={secondaryGoals.includes(goal)}
                        onClick={() => toggle(secondaryGoals, goal, setSecondaryGoals)}
                        className={cn(
                          "min-h-10 cursor-pointer rounded-full border px-4 text-sm transition-colors",
                          secondaryGoals.includes(goal) ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                        )}
                      >
                        {GOAL_LABELS[goal]}
                      </button>
                    ))}
                </div>
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Training experience</legend>
                <div className="grid grid-cols-3 gap-2">
                  {(["beginner", "intermediate", "advanced"] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      aria-pressed={experience === level}
                      onClick={() => setExperience(level)}
                      className={cn(
                        "min-h-12 cursor-pointer rounded-md border px-3 py-2 text-sm font-medium capitalize transition-colors",
                        experience === level ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                      )}
                    >
                      {level}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  FORME also watches your real training history — if you consistently out-train this
                  setting, recommendations adapt (and tell you why).
                </p>
              </fieldset>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setStep("equipment")}>Continue</Button>
                <Button variant="ghost" onClick={() => setStep("profile")}>
                  Back
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {currentStep === "equipment" ? (
        <section className="space-y-6">
          <PageHeader
            eyebrow="Equipment"
            title="What do you have access to?"
            description="Only exercises your equipment actually supports will be selected. Everything is editable later."
          />
          <Card>
            <CardContent className="space-y-5 pt-5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CANONICAL_EQUIPMENT.filter((e) => e.id !== "eq:bodyweight").map((eq) => (
                  <button
                    key={eq.id}
                    type="button"
                    aria-pressed={equipmentIds.includes(eq.id)}
                    onClick={() => toggle(equipmentIds, eq.id, setEquipmentIds)}
                    className={cn(
                      "min-h-12 cursor-pointer rounded-md border px-3 py-2 text-left text-sm transition-colors",
                      equipmentIds.includes(eq.id) ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                    )}
                  >
                    {eq.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Bodyweight training is always included. Household objects and loaded backpacks are
                used only where the loading arrangement is safe (carries, squats, hinges, lunges) —
                never for heavy pressing.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setStep("schedule")}>Continue</Button>
                <Button variant="ghost" onClick={() => setStep("goals")}>
                  Back
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {currentStep === "schedule" ? (
        <section className="space-y-6">
          <PageHeader
            eyebrow="Schedule"
            title="When and how long?"
            description="A realistic schedule beats an ambitious one. FORME adapts when life happens."
          />
          <TrainingProfileFields
            daysPerWeek={daysPerWeek}
            setDaysPerWeek={setDaysPerWeek}
            sessionDurationMinutes={sessionDurationMinutes}
            setSessionDurationMinutes={setSessionDurationMinutes}
            preferredDays={preferredDays}
            setPreferredDays={setPreferredDays}
            environment={environment}
            setEnvironment={setEnvironment}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setStep("restrictions")}>Continue</Button>
            <Button variant="ghost" onClick={() => setStep("equipment")}>
              Back
            </Button>
          </div>
        </section>
      ) : null}

      {currentStep === "restrictions" ? (
        <section className="space-y-6">
          <PageHeader
            eyebrow="Restrictions"
            title="Anything to work around?"
            description="Optional and skippable. FORME never diagnoses — this only tells the planner what to avoid."
          />
          <Card>
            <CardContent className="space-y-5 pt-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Movement patterns to avoid</legend>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["squat", "Squatting"],
                      ["hinge", "Hip hinges"],
                      ["lunge", "Lunges"],
                      ["horizontal_push", "Horizontal pushes"],
                      ["vertical_push", "Overhead work"],
                      ["horizontal_pull", "Rows"],
                      ["vertical_pull", "Pull-ups"],
                      ["carry", "Loaded carries"],
                    ] as const
                  ).map(([pattern, label]) => (
                    <button
                      key={pattern}
                      type="button"
                      aria-pressed={avoidPatterns.includes(pattern)}
                      onClick={() => toggle(avoidPatterns, pattern, setAvoidPatterns)}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-full border px-4 text-sm transition-colors",
                        avoidPatterns.includes(pattern) ? "border-destructive/50 bg-destructive/10" : "border-border hover:bg-secondary",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="space-y-1.5">
                <label htmlFor="limitations" className="text-sm font-medium">
                  Injuries or limitations (free text, optional)
                </label>
                <textarea
                  id="limitations"
                  value={limitationNote}
                  onChange={(e) => setLimitationNote(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="e.g. sensitive left knee — keep squats shallow and conservative"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
                <p className="text-xs text-muted-foreground">
                  Stored verbatim and shown back to you. With a limitation noted, prescriptions add
                  one extra rep of reserve to every set. This is not medical advice.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={async () => {
                    const ok = await saveTrainingProfile();
                    if (ok) setStep("done");
                  }}
                  disabled={saveState === "saving"}
                >
                  {saveState === "saving" ? (
                    <>
                      <Loader2 aria-hidden="true" className="animate-spin" /> Saving…
                    </>
                  ) : (
                    "Finish setup"
                  )}
                </Button>
                <Button variant="ghost" onClick={() => setStep("schedule")}>
                  Back
                </Button>
              </div>
              {errorMessage ? (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessage}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </section>
      ) : null}

      {currentStep === "done" ? (
        <section className="space-y-6">
          <Card>
            <CardHeader>
              <span
                aria-hidden="true"
                className="mb-2 flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent"
              >
                <CheckCircle2 className="size-6" />
              </span>
              <CardTitle className="font-display text-xl">You are set up.</CardTitle>
              <CardDescription>
                Your profile and training preferences are stored on this device. One more step and
                your personalised programme is ready.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {generateError ? (
                <p role="alert" className="text-sm text-destructive">
                  {generateError}
                </p>
              ) : null}
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button onClick={() => void generateFirstProgramme()} disabled={generating}>
                  {generating ? (
                    <>
                      <Loader2 aria-hidden="true" className="animate-spin" /> Building programme…
                    </>
                  ) : (
                    <>
                      <Sparkles aria-hidden="true" /> Generate my programme
                    </>
                  )}
                </Button>
                <Button variant="outline" onClick={() => router.push("/")}>
                  Do it later
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Generation needs the exercise catalogue:{" "}
                <Link href="/exercises" className="text-accent hover:underline">
                  import it on the Exercises page
                </Link>{" "}
                if you have not yet (one-time download).
              </p>
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
