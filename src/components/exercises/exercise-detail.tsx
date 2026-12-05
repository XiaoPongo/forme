"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CircleAlert,
  ImageOff,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/common/empty-state";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import { ensureExerciseMediaCached } from "@/lib/cache/media-cache";
import { getExerciseDetail, type ExerciseDetail as ExerciseDetailData } from "@/modules/exercises";
import {
  REPODB_ATTRIBUTION_LABEL,
  REPODB_ATTRIBUTION_URL,
  REPODB_SOURCE,
} from "@/core/constants/repdb";

const VARIANT_LABELS: Record<string, string> = {
  start: "Start position",
  peak: "Peak contraction",
  main: "Main",
};

/** Human label for slugs and enum values (`upper_legs` → `Upper Legs`). */
function humanLabel(value: string): string {
  return value
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function variantLabel(variant: string): string {
  return VARIANT_LABELS[variant] ?? humanLabel(variant);
}

interface MediaStatus {
  cached: boolean;
  error: string | null;
}

export function ExerciseDetail({ slug }: { slug: string }) {
  const mounted = useMounted();
  const [state, setState] = useState<"loading" | "found" | "missing" | "unavailable">("loading");
  const [detail, setDetail] = useState<ExerciseDetailData | null>(null);
  /** mediaId → offline-cache status (written by the lazy media-cache workflow). */
  const [mediaStatus, setMediaStatus] = useState<Record<string, MediaStatus>>({});
  const [brokenImages, setBrokenImages] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    void (async () => {
      try {
        const repos = await getClientRepos();
        const decodedSlug = decodeURIComponent(slug);
        const loaded = await getExerciseDetail(repos, decodedSlug);
        if (cancelled) return;
        if (!loaded) {
          setState("missing");
          return;
        }
        setDetail(loaded);
        setState("found");
        // Lazy offline caching (Phase 2): fetch images into the media cache
        // and record localCacheKey. Failures are non-fatal — the view still
        // renders with online images.
        const result = await ensureExerciseMediaCached(repos, loaded.exercise.id);
        if (cancelled) return;
        const next: Record<string, MediaStatus> = {};
        for (const outcome of result.outcomes) {
          next[outcome.mediaId] = { cached: outcome.cached, error: outcome.error };
        }
        setMediaStatus(next);
      } catch (err) {
        console.error("[forme] exercise detail load failed:", err);
        if (!cancelled) setState("unavailable");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mounted, slug]);

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading exercise">
        <div className="h-8 w-56 animate-pulse rounded-md bg-muted" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="aspect-[4/3] animate-pulse rounded-lg bg-muted" />
          <div className="aspect-[4/3] animate-pulse rounded-lg bg-muted" />
        </div>
        <div className="h-40 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (state === "missing") {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Exercise not found"
        description="No exercise with this identifier exists in the imported catalogue. It may have been discontinued or the link is stale."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/exercises">Browse the library</Link>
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
        description="IndexedDB is unavailable in this browser context, so the exercise details cannot be loaded."
      />
    );
  }

  const { exercise, media, equipment } = detail!;
  const imageAttribution = media[0]?.attribution ?? null;
  const facts: Array<[string, string | null]> = [
    ["Body part", exercise.bodyPart ? variantLabel(exercise.bodyPart) : null],
    ["Force", exercise.forceType ? variantLabel(exercise.forceType) : null],
    ["Unilateral", exercise.isUnilateral === null ? null : exercise.isUnilateral ? "Yes" : "No"],
    ["Bodyweight", exercise.isBodyweight === null ? null : exercise.isBodyweight ? "Yes" : "No"],
    ["Goals", exercise.goals.length > 0 ? exercise.goals.map(variantLabel).join(", ") : null],
  ];

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
          <Link href="/exercises">
            <ArrowLeft aria-hidden="true" className="size-4" /> Library
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            {exercise.name}
          </h1>
          <div className="flex flex-wrap gap-1.5 pt-1.5">
            <Badge variant="accent">{variantLabel(exercise.category)}</Badge>
            {exercise.exerciseType ? (
              <Badge variant="default">{variantLabel(exercise.exerciseType)}</Badge>
            ) : null}
            {exercise.difficulty ? (
              <Badge variant="outline">{variantLabel(exercise.difficulty)}</Badge>
            ) : null}
          </div>
        </div>
        {exercise.isDeprecated ? (
          <p role="status" className="mt-3 rounded-md border border-border bg-secondary px-3 py-2 text-sm text-muted-foreground">
            This entry is no longer in the source catalogue. It stays available so historical
            records keep resolving.
          </p>
        ) : null}
      </div>

      {/* Images — cached for offline use on first view (Phase 2 media workflow). */}
      {media.length > 0 ? (
        <section aria-label="Exercise images" className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-2">
            {media.map((row) => {
              const status = mediaStatus[row.id];
              const broken = brokenImages.has(row.remoteUrl);
              return (
                <figure key={row.id} className="overflow-hidden rounded-lg border border-border bg-card">
                  <div className="relative aspect-[4/3] bg-muted">
                    {broken ? (
                      <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
                        <ImageOff aria-hidden="true" className="size-6" />
                        <span className="text-xs">
                          {status?.error ? "Image unavailable offline" : "Image could not be loaded"}
                        </span>
                      </div>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element -- deliberate: the raw asset URL is served by the SW media cache (forme-media-v1); next/image would add a server-optimizer dependency that breaks the offline-first design
                      <img
                        src={row.remoteUrl}
                        alt={`${exercise.name} — ${variantLabel(row.variant)}`}
                        loading="lazy"
                        className="size-full object-contain"
                        onError={() =>
                          setBrokenImages((prev) => new Set(prev).add(row.remoteUrl))
                        }
                      />
                    )}
                  </div>
                  <figcaption className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground">
                    <span>{variantLabel(row.variant)}</span>
                    {status ? (
                      status.cached ? (
                        <span className="inline-flex items-center gap-1 text-accent">
                          <WifiOff aria-hidden="true" className="size-3.5" /> Available offline
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1"
                          title={status.error ?? undefined}
                        >
                          <Wifi aria-hidden="true" className="size-3.5" /> Online only
                        </span>
                      )
                    ) : null}
                  </figcaption>
                </figure>
              );
            })}
          </div>
          {imageAttribution ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Images: {imageAttribution} —{" "}
              <a
                href={REPODB_ATTRIBUTION_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                {REPODB_ATTRIBUTION_LABEL}
              </a>
              . Images are cached on this device for offline viewing and never re-published;
              they may not be used as generative-AI input (license terms).
            </p>
          ) : null}
        </section>
      ) : null}

      {exercise.description ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">About this exercise</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-muted-foreground">{exercise.description}</p>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Facts + equipment */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <dl className="divide-y divide-border">
              {facts
                .filter(([, value]) => value !== null)
                .map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-4 py-2">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-right font-medium text-foreground">{value}</dd>
                  </div>
                ))}
            </dl>
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Equipment
              </p>
              {equipment.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {equipment.map((eq) => (
                    <Badge key={eq.id} variant="default">
                      {eq.name}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {exercise.isBodyweight ? "Bodyweight — no equipment." : "No equipment recorded."}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Primary muscles
                </p>
                {exercise.primaryMuscles.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {exercise.primaryMuscles.map((m) => (
                      <Badge key={m} variant="accent">
                        {variantLabel(m)}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Not recorded.</p>
                )}
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Secondary muscles
                </p>
                {exercise.secondaryMuscles.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {exercise.secondaryMuscles.map((m) => (
                      <Badge key={m} variant="outline">
                        {variantLabel(m)}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">None recorded.</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Instructions */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">How to perform</CardTitle>
          </CardHeader>
          <CardContent>
            {exercise.instructions.length > 0 ? (
              <ol className="list-decimal space-y-2.5 pl-5 text-sm leading-relaxed text-muted-foreground">
                {exercise.instructions.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">
                The source does not publish step-by-step instructions for this exercise.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Required attribution on every exercise view. */}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Exercise data by{" "}
        <a
          href={REPODB_ATTRIBUTION_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-accent underline-offset-2 hover:underline"
        >
          {REPODB_ATTRIBUTION_LABEL}
        </a>{" "}
        under the{" "}
        <a
          href={REPODB_SOURCE.license.url}
          target="_blank"
          rel="noopener noreferrer"
          className="underline-offset-2 hover:underline"
        >
          RepDB Free Tier License
        </a>
        . Stored locally for in-app use only.
      </p>
    </div>
  );
}
