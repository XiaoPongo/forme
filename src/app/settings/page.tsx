"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleAlert, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/navigation/theme-toggle";
import { NotificationSettings } from "@/components/notifications/notification-settings";
import { DataDangerCard } from "@/components/settings/data-danger-card";
import { useTheme } from "@/components/providers/theme-provider";
import { APP_NAME, APP_VERSION } from "@/core/constants/app";
import { DB_NAME, DB_SCHEMA_VERSION } from "@/core/constants/db";
import { REPODB_ATTRIBUTION_LABEL, REPODB_ATTRIBUTION_URL, REPODB_SOURCE } from "@/core/constants/repdb";
import type { ProfileRecord, UnitSystem } from "@/core/types";
import type { RestCues } from "@/core/types/settings";
import type { CatalogueStatus } from "@/modules/exercises";
import { StorageCard } from "@/components/settings/storage-card";
import { DataTransferCard } from "@/components/settings/data-transfer-card";
import { useMounted } from "@/hooks/use-mounted";
import { cn } from "@/lib/utils/cn";

type ProfileState = "loading" | "found" | "missing" | "unavailable";

/**
 * Settings — every control here WORKS:
 * - theme: light/dark/system (persists to localStorage, applies pre-paint);
 * - units: writes to the real profile when one exists, otherwise explains why it is disabled;
 * - data & credits: visible RepDB attribution (licence requirement) and storage facts.
 */
export default function SettingsPage() {
  const mounted = useMounted();
  const { preference } = useTheme();
  const [profileState, setProfileState] = useState<ProfileState>("loading");
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueStatus | null>(null);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [weekStartDay, setWeekStartDay] = useState<0 | 1>(1);
  const [restCues, setRestCues] = useState<RestCues>({ sound: false, vibration: false });
  const [restCuesSaving, setRestCuesSaving] = useState(false);

  const saveRestCues = async (value: RestCues) => {
    setRestCuesSaving(true);
    setRestCues(value);
    try {
      const { createFormeRepositories } = await import("@/lib/repositories");
      const { getDb } = await import("@/lib/db/dexie");
      const repos = createFormeRepositories(getDb());
      await repos.settings.set("workout.restCues", value);
    } catch (err) {
      console.error("[forme] rest cues save failed:", err);
    } finally {
      setRestCuesSaving(false);
    }
  };

  const saveWeekStart = async (value: 0 | 1) => {
    setWeekStartDay(value);
    try {
      const { createFormeRepositories } = await import("@/lib/repositories");
      const { getDb } = await import("@/lib/db/dexie");
      const repos = createFormeRepositories(getDb());
      await repos.settings.set("app.weekStartDay", value);
    } catch (err) {
      console.error("[forme] week-start save failed:", err);
    }
  };

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    void (async () => {
      try {
        const { createFormeRepositories } = await import("@/lib/repositories");
        const { getDb } = await import("@/lib/db/dexie");
        const repos = createFormeRepositories(getDb());
        const current = await repos.profiles.getCurrent();
        const { getCatalogueStatus } = await import("@/modules/exercises");
        const catalogueStatus = await getCatalogueStatus(repos);
        const storedWeekStart = await repos.settings.get("app.weekStartDay" as never);
        const storedCues = await repos.settings.get("workout.restCues" as never);
        if (cancelled) return;
        setCatalogue(catalogueStatus);
        setWeekStartDay((storedWeekStart as 0 | 1 | null) ?? 1);
        setRestCues((storedCues as RestCues | null) ?? { sound: false, vibration: false });
        if (current) {
          setProfile(current);
          setProfileState("found");
        } else {
          setProfileState("missing");
        }
      } catch (err) {
        console.error("[forme] settings load failed:", err);
        if (!cancelled) setProfileState("unavailable");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mounted]);

  const changeUnits = async (unitSystem: UnitSystem) => {
    if (!profile) return;
    setUnitError(null);
    try {
      const { createFormeRepositories } = await import("@/lib/repositories");
      const { getDb } = await import("@/lib/db/dexie");
      const repos = createFormeRepositories(getDb());
      const updated = await repos.profiles.update(profile.id, { unitSystem });
      setProfile(updated);
    } catch (error) {
      setUnitError(
        "The unit preference could not be saved (storage blocked?). Check IndexedDB availability.",
      );
      void error;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Preferences"
        title="Settings"
        description="App preferences and data facts. All settings are stored locally on this device."
      />

      {/* Appearance */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Appearance</CardTitle>
          <CardDescription>
            Light, dark, or follow your device. Stored on this device and applied before the app
            paints, so there is no flash.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-w-xs">
            <ThemeToggle />
          </div>
          {mounted ? (
            <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
              Current preference: {preference === "system" ? "Match device" : preference === "dark" ? "Dark" : "Light"}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Reminders (local notifications) */}
      <NotificationSettings />

      {/* Units */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Units</CardTitle>
          <CardDescription>
            {profileState === "found"
              ? "Applies to weight, measurements and hydration displays."
              : "Available after you set up a profile — units belong to your profile record."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {profileState === "loading" ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-4 animate-spin" /> Loading profile…
            </div>
          ) : null}
          {profileState === "missing" ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">No profile yet.</p>
              <Button asChild size="sm">
                <Link href="/onboarding">Set up FORME</Link>
              </Button>
            </div>
          ) : null}
          {profileState === "unavailable" ? (
            <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
              <CircleAlert aria-hidden="true" className="size-4" /> IndexedDB is unavailable in this
              browser context, so profile settings cannot be loaded.
            </p>
          ) : null}
          {profileState === "found" && profile ? (
            <>
              <div className="grid max-w-xs grid-cols-2 gap-2">
                {(
                  [
                    { value: "metric", label: "Metric", hint: "kg · cm · ml" },
                    { value: "imperial", label: "Imperial", hint: "lb · in · fl oz" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={profile.unitSystem === option.value}
                    disabled={false}
                    onClick={() => void changeUnits(option.value)}
                    className={cn(
                      "flex min-h-16 cursor-pointer flex-col items-start justify-center rounded-md border px-4 py-2 text-left transition-colors",
                      profile.unitSystem === option.value
                        ? "border-accent bg-accent-soft"
                        : "border-border hover:bg-secondary",
                    )}
                  >
                    <span className="text-sm font-medium">{option.label}</span>
                    <span className="text-xs text-muted-foreground">{option.hint}</span>
                  </button>
                ))}
              </div>
              {unitError ? (
                <p role="alert" className="text-sm text-destructive">
                  {unitError}
                </p>
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Storage protection */}
      <StorageCard />

      <DataTransferCard />

      {/* Week start (analytics buckets) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Week start</CardTitle>
          <CardDescription>Sets the first day of the week used by the progress and consistency charts.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex max-w-xs flex-col gap-1.5">
            <label htmlFor="week-start" className="text-sm">Weeks begin on</label>
            <select
              id="week-start"
              value={weekStartDay}
              onChange={(e) => void saveWeekStart(Number(e.target.value) as 0 | 1)}
              className="rounded-md border border-border bg-background px-3 py-2 text-sm"
            >
              <option value={1}>Monday</option>
              <option value={0}>Sunday</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Workout cues */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Workout cues</CardTitle>
          <CardDescription>
            Optional feedback when a rest timer ends. Both are off by default; sound requires
            having tapped in the app first (browser autoplay rules), vibration works on Android
            and respects your device settings.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3" aria-busy={restCuesSaving}>
          <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
            <div>
              <label htmlFor="cue-sound" className="text-sm font-medium">Sound</label>
              <p className="mt-0.5 text-xs text-muted-foreground">A short three-beep cue.</p>
            </div>
            <button
              id="cue-sound"
              role="switch"
              aria-checked={restCues.sound}
              aria-label="Rest timer sound"
              onClick={() => void saveRestCues({ ...restCues, sound: !restCues.sound })}
              className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors after:absolute after:-inset-2.5 after:content-[''] ${restCues.sound ? "bg-primary border-primary" : "bg-muted border-border"}`}
            >
              <span className={`block size-5 rounded-full bg-background shadow transition-transform ${restCues.sound ? "translate-x-5" : "translate-x-0.5"}`} />
            </button>
          </div>
          <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
            <div>
              <label htmlFor="cue-vibrate" className="text-sm font-medium">Vibration</label>
              <p className="mt-0.5 text-xs text-muted-foreground">A short buzz where the device supports it.</p>
            </div>
            <button
              id="cue-vibrate"
              role="switch"
              aria-checked={restCues.vibration}
              aria-label="Rest timer vibration"
              onClick={() => void saveRestCues({ ...restCues, vibration: !restCues.vibration })}
              className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors after:absolute after:-inset-2.5 after:content-[''] ${restCues.vibration ? "bg-primary border-primary" : "bg-muted border-border"}`}
            >
              <span className={`block size-5 rounded-full bg-background shadow transition-transform ${restCues.vibration ? "translate-x-5" : "translate-x-0.5"}`} />
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Data & credits */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Data &amp; credits</CardTitle>
          <CardDescription>
            {APP_NAME} is local-first: your records live in this browser&apos;s IndexedDB and are never
            uploaded. No account, no analytics, no tracking.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed text-muted-foreground">
          <dl className="divide-y divide-border">
            <div className="flex items-baseline justify-between gap-4 py-2.5">
              <dt>Database</dt>
              <dd className="font-medium text-foreground">
                {DB_NAME} · schema v{DB_SCHEMA_VERSION}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-2.5">
              <dt>Exercise catalogue</dt>
              <dd className="text-right font-medium text-foreground">
                {catalogue ? (
                  catalogue.imported ? (
                    <>
                      <Link href="/exercises" className="text-accent hover:underline">
                        {catalogue.exerciseCount.toLocaleString("en")} exercises
                      </Link>
                      {" · "}
                      schema v{catalogue.meta?.schemaVersion ?? "?"}
                      {catalogue.meta
                        ? ` · imported ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(catalogue.meta.importedAt))}`
                        : ""}
                    </>
                  ) : (
                    <>
                      Not imported —{" "}
                      <Link href="/exercises" className="text-accent hover:underline">
                        import in the library
                      </Link>
                    </>
                  )
                ) : profileState === "unavailable" ? (
                  "Unavailable"
                ) : (
                  "Loading…"
                )}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-2.5">
              <dt>Version</dt>
              <dd className="font-medium text-foreground tabular-nums">
                {APP_NAME} v{APP_VERSION}
              </dd>
            </div>
          </dl>
          <p>
            The exercise library&apos;s data and images come from{" "}
            <a
              href={REPODB_ATTRIBUTION_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent underline-offset-2 hover:underline"
            >
              {REPODB_ATTRIBUTION_LABEL}
            </a>{" "}
            under the RepDB Free Tier License (
            <a
              href={REPODB_SOURCE.license.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-2 hover:underline"
            >
              license terms
            </a>
            ): free for in-app use with attribution; no dataset redistribution; no generative-AI
            derivation of its images.
          </p>
        </CardContent>
      </Card>
      {/* Danger zone — last, deliberately */}
      <DataDangerCard />
    </div>
  );
}
