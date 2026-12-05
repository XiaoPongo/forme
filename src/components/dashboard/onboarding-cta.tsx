"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOnboardingStore } from "@/stores/onboarding.store";
import { useMounted } from "@/hooks/use-mounted";

type CtaState = "loading" | "start" | "continue" | "done";

/**
 * Home call-to-action. Reflects REAL state only:
 * - "done" when onboarding is marked complete (checked once against IndexedDB);
 * - "continue"/"start" from the persisted wizard position;
 * - nothing fabricated while loading.
 */
export function OnboardingCta() {
  const mounted = useMounted();
  const started = useOnboardingStore((s) => s.started);
  const step = useOnboardingStore((s) => s.currentStep);
  const [state, setState] = useState<CtaState>("loading");
  const [completedAt, setCompletedAt] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const { createFormeRepositories } = await import("@/lib/repositories");
        const { getDb } = await import("@/lib/db/dexie");
        const repos = createFormeRepositories(getDb());
        const at = await repos.settings.getOnboardingCompletedAt();
        if (cancelled) return;
        if (at) {
          setCompletedAt(new Date(at));
          setState("done");
        } else {
          setState(started && step !== "welcome" ? "continue" : "start");
        }
      } catch (err) {
        // Storage unavailable — the onboarding page explains that; the CTA
        // still offers to start. Logged so real failures are visible.
        console.error("[forme] onboarding state probe failed:", err);
        if (!cancelled) setState("start");
      }
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, [started, step]);

  if (!mounted) {
    // Neutral placeholder keeps layout stable without guessing state.
    return (
      <Button asChild variant="accent" size="lg" aria-hidden="true" tabIndex={-1}>
        <Link href="/onboarding">Set up FORME</Link>
      </Button>
    );
  }

  if (state === "done" && completedAt) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Button asChild size="lg">
          <Link href="/workouts">
            Go to Workouts <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        <p className="text-xs text-muted-foreground">
          Setup completed on{" "}
          {completedAt.toLocaleDateString(undefined, { dateStyle: "medium" })}.
        </p>
      </div>
    );
  }

  return (
    <Button asChild variant="accent" size="lg">
      <Link href="/onboarding">
        {state === "continue" ? "Continue setup" : "Set up FORME"} <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  );
}
