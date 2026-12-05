"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleAlert, Loader2, UserRound } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatUtcOffset } from "@/core/domain/day";
import type { ProfileRecord } from "@/core/types/profile";
import { useMounted } from "@/hooks/use-mounted";
import { TrainingProfileEditor } from "@/components/profile/training-profile-editor";

type LoadState = "loading" | "found" | "missing" | "unavailable";

/**
 * Profile page — reads the REAL current profile from IndexedDB through the
 * repository (never Dexie directly, never fabricated).
 */
export default function ProfilePage() {
  const mounted = useMounted();
  const [state, setState] = useState<LoadState>("loading");
  const [profile, setProfile] = useState<ProfileRecord | null>(null);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    void (async () => {
      try {
        const { createFormeRepositories } = await import("@/lib/repositories");
        const { getDb } = await import("@/lib/db/dexie");
        const repos = createFormeRepositories(getDb());
        const current = await repos.profiles.getCurrent();
        if (cancelled) return;
        if (current) {
          setProfile(current);
          setState("found");
        } else {
          setState("missing");
        }
      } catch (err) {
        console.error("[forme] profile load failed:", err);
        if (!cancelled) setState("unavailable");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mounted]);

  const createdAt = profile ? new Date(profile.createdAt) : null;

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Profile"
        description="Your local training profile. Everything here is stored on this device only."
      />

      {!mounted || state === "loading" ? (
        <div className="flex min-h-[30vh] items-center justify-center text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-5 animate-spin" />
          <span className="sr-only">Loading profile</span>
        </div>
      ) : null}

      {mounted && state === "missing" ? (
        <EmptyState
          icon={UserRound}
          title="No profile yet"
          description="Set up FORME to create your local profile — a display name and preferred units is all it takes. No account required."
          action={
            <Button asChild>
              <Link href="/onboarding">Set up FORME</Link>
            </Button>
          }
        />
      ) : null}

      {mounted && state === "unavailable" ? (
        <EmptyState
          icon={CircleAlert}
          title="Storage unavailable"
          description="This browser is blocking IndexedDB (private mode or disabled storage), so FORME cannot read your profile. Enable site data for this app and reload."
          action={
            <Button asChild variant="outline">
              <Link href="/settings">Open settings</Link>
            </Button>
          }
        />
      ) : null}

      {mounted && state === "found" && profile ? (
        <Card>
          <CardContent className="pt-5">
            <dl className="divide-y divide-border">
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-muted-foreground">Name</dt>
                <dd className="text-sm font-medium">{profile.name}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-muted-foreground">Units</dt>
                <dd className="text-sm font-medium">
                  {profile.unitSystem === "imperial" ? "Imperial (lb · in · fl oz)" : "Metric (kg · cm · ml)"}
                </dd>
              </div>
              {profile.timezone ? (
                <div className="flex items-baseline justify-between gap-4 py-3">
                  <dt className="text-sm text-muted-foreground">Timezone</dt>
                  <dd className="text-sm font-medium">{profile.timezone}</dd>
                </div>
              ) : null}
              {createdAt ? (
                <div className="flex items-baseline justify-between gap-4 py-3">
                  <dt className="text-sm text-muted-foreground">Created</dt>
                  <dd className="text-sm font-medium tabular-nums">
                    {createdAt.toLocaleDateString(undefined, { dateStyle: "medium" })}
                    {" · "}
                    {formatUtcOffset(-createdAt.getTimezoneOffset())}
                  </dd>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-muted-foreground">Storage</dt>
                <dd className="text-sm font-medium">IndexedDB (local only)</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      ) : null}

      {mounted && state === "found" ? <TrainingProfileEditor /> : null}
    </div>
  );
}
