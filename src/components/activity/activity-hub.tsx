"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BedDouble,
  CircleAlert,
  ClipboardCheck,
  Droplets,
  HeartPulse,
  ImageOff,
  Loader2,
  Ruler,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import { currentLocalDay } from "@/core/domain/day";
import { CARDIO_ACTIVITIES, type CardioActivity } from "@/core/types/training";
import { cn } from "@/lib/utils/cn";

/**
 * Activity & wellbeing (Phase 3): recovery check-in, sleep, hydration,
 * body measurements, progress photos (private, locally stored) and standalone
 * cardio logging. All manual, offline, no wearables, no medical claims, and
 * never a guilt mechanism — nothing here is mandatory.
 */

const TABS = ["checkin", "sleep", "hydration", "body", "photos", "cardio"] as const;
type Tab = (typeof TABS)[number];

const TAB_LABELS: Record<Tab, string> = {
  checkin: "Check-in",
  sleep: "Sleep",
  hydration: "Hydration",
  body: "Body",
  photos: "Photos",
  cardio: "Cardio",
};

const TAB_ICONS: Record<Tab, typeof HeartPulse> = {
  checkin: ClipboardCheck,
  sleep: BedDouble,
  hydration: Droplets,
  body: Ruler,
  photos: ImageOff,
  cardio: HeartPulse,
};

const RATING_VALUES = [1, 2, 3, 4, 5] as const;

export function ActivityHub({ initialTab = "checkin" }: { initialTab?: Tab }) {
  const mounted = useMounted();
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [tab, setTab] = useState<Tab>(initialTab);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Check-in
  const [soreness, setSoreness] = useState(0);
  const [fatigue, setFatigue] = useState(0);
  const [checkInDone, setCheckInDone] = useState(false);

  // Sleep
  const [sleepStart, setSleepStart] = useState("");
  const [sleepEnd, setSleepEnd] = useState("");
  const [sleepQuality, setSleepQuality] = useState(0);
  const [sleepSaved, setSleepSaved] = useState(false);
  const [sleepHistory, setSleepHistory] = useState<Array<{ durationMinutes: number; quality: number | null; startedAt: string }>>([]);

  // Hydration
  const [hydrationTotal, setHydrationTotal] = useState(0);
  const [hydrationTarget, setHydrationTarget] = useState<number>(2000);
  const [hydrationSaved, setHydrationSaved] = useState(false);

  // Body
  const [weight, setWeight] = useState("");
  const [waist, setWaist] = useState("");
  const [bodySaved, setBodySaved] = useState(false);

  // Photos
  const [photos, setPhotos] = useState<Array<{ id: string; url: string; localDate: string }>>([]);

  // Cardio
  const [cardioActivity, setCardioActivity] = useState<CardioActivity>("walking");
  const [cardioMinutes, setCardioMinutes] = useState("30");
  const [cardioDistance, setCardioDistance] = useState("");
  const [cardioSaved, setCardioSaved] = useState(false);
  const [cardioEffort, setCardioEffort] = useState("");
  const [cardioHistory, setCardioHistory] = useState<Array<{ id: string; activity: string; durationMinutes: number; distanceMeters: number | null; startedAt: string }>>([]);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const pid = await repos.settings.getCurrentProfileId();
    if (!pid) {
      setState("ready");
      return;
    }
    setProfileId(pid);
    const day = currentLocalDay(new Date());
    const [hydration, target, sleep, photosRows, cardioRows] = await Promise.all([
      repos.wellbeing.totalHydrationForDay(pid, day.localDate),
      repos.settings.get("hydration.dailyTargetMl" as never) as Promise<number | null>,
      repos.wellbeing.listSleepEntries(pid, 7),
      repos.wellbeing.listProgressPhotos(pid, 30),
      repos.cardio.list(pid, 15),
    ]);
    setHydrationTotal(hydration);
    setHydrationTarget(target ?? 2000);
    setSleepHistory(sleep.map((s) => ({ durationMinutes: s.durationMinutes, quality: s.quality, startedAt: s.startedAt })));
    setCardioHistory(cardioRows.map((c) => ({ id: c.id, activity: c.activity, durationMinutes: c.durationMinutes, distanceMeters: c.distanceMeters, startedAt: c.startedAt })));
    // Create object URLs for the stored photo blobs.
    const urls = photosRows.map((p) => ({ id: p.id, url: URL.createObjectURL(p.blob), localDate: p.localDate }));
    setPhotos(urls);
    setState("ready");
  }, []);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (err) {
        // Never swallow load failures silently — surface them for diagnosis.
        console.error("[activity] load failed:", err);
        setLoadError(err instanceof Error ? err.message : String(err));
        setState("unavailable");
      }
    })();
  }, [mounted, load]);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    }
  };

  const saveCheckIn = () =>
    run(async () => {
      const repos = await getClientRepos();
      const day = currentLocalDay(new Date());
      await repos.wellbeing.upsertRecoveryEntry({
        profileId: profileId!,
        localDate: day.localDate,
        utcOffsetMinutes: day.utcOffsetMinutes,
        soreness,
        fatigue,
        motivation: null,
        stress: null,
        note: null,
      });
      setCheckInDone(true);
    });

  const saveSleep = () =>
    run(async () => {
      const repos = await getClientRepos();
      const day = currentLocalDay(new Date());
      await repos.wellbeing.addSleepEntry({
        profileId: profileId!,
        startedAt: new Date(sleepStart).toISOString(),
        endedAt: new Date(sleepEnd).toISOString(),
        localDate: day.localDate,
        utcOffsetMinutes: day.utcOffsetMinutes,
        quality: sleepQuality || null,
        note: null,
      });
      setSleepSaved(true);
      await load();
    });

  const addWater = (ml: number) =>
    run(async () => {
      const repos = await getClientRepos();
      const day = currentLocalDay(new Date());
      await repos.wellbeing.addHydrationEntry({
        profileId: profileId!,
        localDate: day.localDate,
        utcOffsetMinutes: day.utcOffsetMinutes,
        amountMl: ml,
        beverageType: null,
      });
      setHydrationTotal((t) => t + ml);
      setHydrationSaved(true);
    });

  const saveTarget = () =>
    run(async () => {
      const repos = await getClientRepos();
      await repos.settings.set("hydration.dailyTargetMl" as never, hydrationTarget as never);
      setHydrationSaved(true);
    });

  const saveBody = () =>
    run(async () => {
      const repos = await getClientRepos();
      const day = currentLocalDay(new Date());
      if (weight.trim() !== "") {
        await repos.measurements.addWeightEntry({
          profileId: profileId!,
          weightKg: Number(weight),
          localDate: day.localDate,
          utcOffsetMinutes: day.utcOffsetMinutes,
          source: "manual",
          note: null,
        });
      }
      if (waist.trim() !== "") {
        await repos.measurements.addBodyMeasurement({
          profileId: profileId!,
          site: "waist",
          valueCm: Number(waist),
          localDate: day.localDate,
          utcOffsetMinutes: day.utcOffsetMinutes,
          note: null,
        });
      }
      setBodySaved(true);
    });

  const addPhoto = (file: File) =>
    run(async () => {
      const repos = await getClientRepos();
      const day = currentLocalDay(new Date());
      await repos.wellbeing.addProgressPhoto(
        {
          profileId: profileId!,
          localDate: day.localDate,
          utcOffsetMinutes: day.utcOffsetMinutes,
          mimeType: file.type as "image/jpeg" | "image/png" | "image/webp",
          viewAngle: "front",
          note: null,
        },
        file,
      );
      await load();
    });

  const deletePhoto = (photoId: string) =>
    run(async () => {
      const repos = await getClientRepos();
      await repos.wellbeing.deleteProgressPhoto(profileId!, photoId);
      await load();
    });

  const saveCardio = () =>
    run(async () => {
      setCardioSaved(false);
      const repos = await getClientRepos();
      const day = currentLocalDay(new Date());
      await repos.cardio.add({
        profileId: profileId!,
        activity: cardioActivity,
        exerciseId: null,
        startedAt: new Date().toISOString(),
        durationMinutes: Number(cardioMinutes),
        distanceMeters: cardioDistance.trim() === "" ? null : Number(cardioDistance),
        effort: cardioEffort.trim() === "" ? null : Number(cardioEffort),
        localDate: day.localDate,
        utcOffsetMinutes: day.utcOffsetMinutes,
        notes: null,
      });
      await load();
      setCardioSaved(true);
    });

  const deleteCardio = (id: string) =>
    run(async () => {
      const repos = await getClientRepos();
      await repos.cardio.remove(profileId!, id);
      await load();
    });

  if (!mounted || state === "loading") {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-5 animate-spin" />
      </div>
    );
  }

  if (state === "unavailable") {
    return (
      <div>
        <PageHeader
          eyebrow="Wellbeing"
          title="Activity"
          description="Recovery, sleep, hydration, body metrics and cardio — all optional, all local."
        />
        <EmptyState
          icon={CircleAlert}
          title="Storage unavailable"
          description={
            loadError
              ? `Lifestyle tracking could not load: ${loadError}`
              : "IndexedDB is unavailable, so lifestyle tracking cannot load."
          }
        />
      </div>
    );
  }

  if (!profileId) {
    return (
      <div>
        <PageHeader
          eyebrow="Wellbeing"
          title="Activity"
          description="Recovery, sleep, hydration, body metrics and cardio — all optional, all local."
        />
        <EmptyState
          icon={CircleAlert}
          title="No profile yet"
          description="Complete setup first — lifestyle tracking is tied to your local profile."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Wellbeing"
        title="Activity"
        description="Recovery, sleep, hydration, body metrics, private progress photos and cardio — all optional, all local, all manual. No wearables, no guilt."
      />

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = TAB_ICONS[t];
          return (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                "flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm transition-colors",
                tab === t ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
              )}
            >
              <Icon aria-hidden="true" className="size-4" /> {TAB_LABELS[t]}
            </button>
          );
        })}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {/* --- Check-in --- */}
      {tab === "checkin" ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Daily readiness check-in</CardTitle>
            <CardDescription>
              Subjective, 1–5. One rough night never forces a lighter session — combined signals do. No opaque scores.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {(["Soreness", "Fatigue"] as const).map(([label, setter]) => (
              <fieldset key={label} className="space-y-2">
                <legend className="text-sm font-medium">{label}</legend>
                <div className="flex gap-2">
                  {RATING_VALUES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={setter === "Soreness" ? soreness === n : fatigue === n}
                      onClick={() => (setter === "Soreness" ? setSoreness(n) : setFatigue(n))}
                      className={cn(
                        "size-11 cursor-pointer rounded-md border text-sm font-semibold",
                        (setter === "Soreness" ? soreness : fatigue) === n ? "border-accent bg-accent-soft" : "border-border",
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">1 = none · 5 = severe</p>
              </fieldset>
            ))}
            <Button onClick={() => void saveCheckIn()} disabled={soreness === 0 && fatigue === 0}>
              Save check-in
            </Button>
            {checkInDone ? <Badge variant="accent">Saved</Badge> : null}
          </CardContent>
        </Card>
      ) : null}

      {/* --- Sleep --- */}
      {tab === "sleep" ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Log sleep</CardTitle>
            <CardDescription>Duration and optional quality. Stored with the morning-after date.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Went to bed</span>
                <input
                  type="datetime-local"
                  value={sleepStart}
                  onChange={(e) => setSleepStart(e.target.value)}
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Woke up</span>
                <input
                  type="datetime-local"
                  value={sleepEnd}
                  onChange={(e) => setSleepEnd(e.target.value)}
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm"
                />
              </label>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Quality (optional)</legend>
              <div className="flex gap-2">
                {RATING_VALUES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={sleepQuality === n}
                    onClick={() => setSleepQuality(n)}
                    className={cn(
                      "size-11 cursor-pointer rounded-md border text-sm font-semibold",
                      sleepQuality === n ? "border-accent bg-accent-soft" : "border-border",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </fieldset>
            <Button onClick={() => void saveSleep()} disabled={!sleepStart || !sleepEnd}>
              Save sleep
            </Button>
            {sleepSaved ? <Badge variant="accent">Saved</Badge> : null}
            {sleepHistory.length > 0 ? (
              <ul className="space-y-1.5 pt-2 text-sm text-muted-foreground">
                {sleepHistory.map((s, i) => (
                  <li key={i}>
                    {new Date(s.startedAt).toLocaleDateString("en", { dateStyle: "medium" })} —{" "}
                    {Math.round((s.durationMinutes / 60) * 10) / 10} h
                    {s.quality ? ` (rated ${s.quality}/5)` : ""}
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* --- Hydration --- */}
      {tab === "hydration" ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Hydration</CardTitle>
            <CardDescription>
              Today: {(hydrationTotal / 1000).toFixed(2)} L of {(hydrationTarget / 1000).toFixed(2)} L target.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${Math.min(100, (hydrationTotal / hydrationTarget) * 100)}%` }}
                role="progressbar"
                aria-valuenow={hydrationTotal}
                aria-valuemin={0}
                aria-valuemax={hydrationTarget}
                aria-label="Hydration progress"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {[200, 250, 500].map((ml) => (
                <Button key={ml} variant="outline" size="sm" onClick={() => void addWater(ml)}>
                  +{ml} ml
                </Button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Daily target (ml)</span>
                <input
                  type="number"
                  min={500}
                  max={10000}
                  step={100}
                  value={hydrationTarget}
                  onChange={(e) => setHydrationTarget(Number(e.target.value) || 2000)}
                  className="h-11 w-32 rounded-md border border-border bg-card px-3 text-sm"
                />
              </label>
              <Button variant="outline" onClick={() => void saveTarget()}>
                Save target
              </Button>
              {hydrationSaved ? <Badge variant="accent">Saved</Badge> : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* --- Body --- */}
      {tab === "body" ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Body measurements</CardTitle>
            <CardDescription>
              Weight (once per day, re-logging replaces) and circumference. A manual body-fat estimate can be added on any day.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Weight (kg)</span>
                <input
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Waist (cm, optional)</span>
                <input
                  type="number"
                  step="0.5"
                  inputMode="decimal"
                  value={waist}
                  onChange={(e) => setWaist(e.target.value)}
                  className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm"
                />
              </label>
            </div>
            <Button onClick={() => void saveBody()} disabled={weight.trim() === "" && waist.trim() === ""}>
              Save measurements
            </Button>
            {bodySaved ? <Badge variant="accent">Saved</Badge> : null}
          </CardContent>
        </Card>
      ) : null}

      {/* --- Photos --- */}
      {tab === "photos" ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Progress photos</CardTitle>
            <CardDescription>
              Private by design: stored as blobs in this browser&apos;s database, never uploaded,
              excluded from exports unless you explicitly include them, deletable at any time.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-4 py-2 text-sm hover:bg-secondary">
              Add a photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void addPhoto(file);
                }}
              />
            </label>
            {photos.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map((p) => (
                  <figure key={p.id} className="overflow-hidden rounded-lg border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element -- local blob URL from IndexedDB */}
                    <img src={p.url} alt={`Progress photo ${p.localDate}`} className="aspect-square w-full object-cover" />
                    <figcaption className="flex items-center justify-between px-2 py-1 text-xs text-muted-foreground">
                      {p.localDate}
                      <button
                        type="button"
                        aria-label="Delete photo"
                        onClick={() => void deletePhoto(p.id)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      </button>
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No photos yet — entirely optional.</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* --- Cardio --- */}
      {tab === "cardio" ? (
        <>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Log a cardio session</CardTitle>
              <CardDescription>
                Manual logging — walking, running, cycling and more. Duration, optional distance and
                subjective effort. Pace is derived for display only.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {CARDIO_ACTIVITIES.map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={cardioActivity === a}
                    onClick={() => setCardioActivity(a)}
                    className={cn(
                      "min-h-10 cursor-pointer rounded-full border px-3 text-sm capitalize transition-colors",
                      cardioActivity === a ? "border-accent bg-accent-soft" : "border-border hover:bg-secondary",
                    )}
                  >
                    {a.replace(/_/g, " ")}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">Duration (min)</span>
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={cardioMinutes}
                    onChange={(e) => setCardioMinutes(e.target.value)}
                    className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">Distance (m, optional)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={cardioDistance}
                    onChange={(e) => setCardioDistance(e.target.value)}
                    className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">Effort 1–10 (optional)</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    inputMode="numeric"
                    value={cardioEffort}
                    onChange={(e) => setCardioEffort(e.target.value)}
                    className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm"
                  />
                </label>
              </div>
              <Button onClick={() => void saveCardio()} disabled={Number(cardioMinutes) <= 0}>
                Save cardio session
              </Button>
              {cardioSaved ? (
                <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                  Cardio session logged — see Recent cardio below.
                </p>
              ) : null}
            </CardContent>
          </Card>

          {cardioHistory.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Recent cardio</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {cardioHistory.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium capitalize">{c.activity.replace(/_/g, " ")}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(c.startedAt).toLocaleDateString("en", { dateStyle: "medium" })} · {c.durationMinutes} min
                        {c.distanceMeters ? ` · ${(c.distanceMeters / 1000).toFixed(2)} km · ${Math.round((c.durationMinutes / (c.distanceMeters / 1000)) * 10) / 10} min/km` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete cardio session"
                      onClick={() => void deleteCardio(c.id)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
