"use client";

import { cn } from "@/lib/utils/cn";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Shared schedule fields (onboarding + profile editor): days per week,
 * session duration, preferred weekdays and training environment. Pure UI —
 * state lives with the caller.
 */

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const ENVIRONMENTS: Array<{ value: "home" | "gym" | "outdoor" | "mixed" | "travel"; label: string }> = [
  { value: "home", label: "Home" },
  { value: "gym", label: "Gym" },
  { value: "outdoor", label: "Outdoor" },
  { value: "mixed", label: "Mixed" },
  { value: "travel", label: "Travel" },
];

export interface TrainingProfileFieldsProps {
  daysPerWeek: number;
  setDaysPerWeek: (n: number) => void;
  sessionDurationMinutes: number;
  setSessionDurationMinutes: (n: number) => void;
  preferredDays: number[];
  setPreferredDays: (days: number[]) => void;
  environment: "home" | "gym" | "outdoor" | "mixed" | "travel";
  setEnvironment: (env: "home" | "gym" | "outdoor" | "mixed" | "travel") => void;
}

const DURATIONS = [15, 20, 30, 45, 60, 75, 90] as const;

export function TrainingProfileFields({
  daysPerWeek,
  setDaysPerWeek,
  sessionDurationMinutes,
  setSessionDurationMinutes,
  preferredDays,
  setPreferredDays,
  environment,
  setEnvironment,
}: TrainingProfileFieldsProps) {
  const toggleDay = (day: number) =>
    setPreferredDays(
      preferredDays.includes(day)
        ? preferredDays.filter((d) => d !== day)
        : [...preferredDays, day],
    );

  return (
    <Card>
      <CardContent className="space-y-6 pt-5">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Sessions per week</legend>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={daysPerWeek === n}
                onClick={() => setDaysPerWeek(n)}
                className={cn(
                  "size-12 cursor-pointer rounded-md border text-sm font-semibold transition-colors",
                  daysPerWeek === n ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Typical session length</legend>
          <div className="flex flex-wrap gap-2">
            {DURATIONS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-pressed={sessionDurationMinutes === minutes}
                onClick={() => setSessionDurationMinutes(minutes)}
                className={cn(
                  "min-h-11 cursor-pointer rounded-md border px-4 text-sm font-medium transition-colors",
                  sessionDurationMinutes === minutes ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                )}
              >
                {minutes} min
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Preferred days (optional)</legend>
          <div className="flex flex-wrap gap-2">
            {DAY_LABELS.map((label, index) => (
              <button
                key={label}
                type="button"
                aria-pressed={preferredDays.includes(index)}
                onClick={() => toggleDay(index)}
                className={cn(
                  "min-h-11 w-14 cursor-pointer rounded-md border text-sm font-medium transition-colors",
                  preferredDays.includes(index) ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Advisory only — life happens, and the schedule adapts without stacking missed workouts.
          </p>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Main training environment</legend>
          <div className="flex flex-wrap gap-2">
            {ENVIRONMENTS.map((env) => (
              <button
                key={env.value}
                type="button"
                aria-pressed={environment === env.value}
                onClick={() => setEnvironment(env.value)}
                className={cn(
                  "min-h-11 cursor-pointer rounded-md border px-4 text-sm font-medium transition-colors",
                  environment === env.value ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                )}
              >
                {env.label}
              </button>
            ))}
          </div>
        </fieldset>
      </CardContent>
    </Card>
  );
}
