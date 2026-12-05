"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { CircleAlert, ImageOff, Loader2, Search, SearchX, TriangleAlert, WifiOff } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CatalogueImportCard } from "@/components/exercises/catalogue-import-card";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import { loadLibrary, type LibraryData } from "@/modules/exercises";
import {
  REPODB_ATTRIBUTION_LABEL,
  REPODB_ATTRIBUTION_URL,
  REPODB_SOURCE,
} from "@/core/constants/repdb";
import type { ExerciseCategory, ExerciseRecord } from "@/core/types/exercise";

/**
 * Exercise library (Phase 2B discovery): search (names, muscles, equipment +
 * curated aliases), primary/secondary muscle, category, body part, equipment,
 * difficulty, movement pattern, exercise type, laterality, load and offline
 * filters, five sort orders, thumbnails with offline indicators, and a media
 * manager (group download, retry, cache removal, usage facts). Filtering is
 * in-memory over one sorted load — the catalogue is ~708 rows, so every
 * interaction stays offline-instant.
 */

const PAGE_SIZE = 60;

const CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  strength: "Strength",
  stretching: "Stretching",
  cardio: "Cardio",
  mobility: "Mobility",
  other: "Other",
};

const DIFFICULTIES = ["beginner", "intermediate", "advanced"] as const;

const PATTERN_OPTIONS: Array<[string, string]> = [
  ["horizontal_push", "Horizontal push"],
  ["vertical_push", "Vertical push"],
  ["horizontal_pull", "Horizontal pull"],
  ["vertical_pull", "Vertical pull"],
  ["squat", "Squat"],
  ["hinge", "Hip hinge"],
  ["lunge", "Lunge"],
  ["carry", "Carry"],
  ["anti_extension", "Anti-extension"],
  ["anti_rotation", "Anti-rotation"],
  ["lateral_stability", "Lateral stability"],
  ["flexion", "Flexion"],
  ["extension", "Extension"],
  ["locomotion", "Locomotion"],
  ["cardio", "Cardio"],
  ["mobility", "Mobility"],
  ["flexibility", "Flexibility"],
];

type SortOption = "az" | "za" | "difficulty" | "recent" | "equipment";

interface LibraryFilters {
  query: string;
  category: ExerciseCategory | "all";
  bodyPart: string;
  primaryMuscle: string;
  secondaryMuscle: string;
  equipment: string;
  difficulty: string;
  pattern: string;
  exerciseType: string;
  unilateral: "all" | "yes";
  bodyweight: "all" | "yes" | "loaded";
  media: "all" | "available";
}

const EMPTY_FILTERS: LibraryFilters = {
  query: "",
  category: "all",
  bodyPart: "all",
  primaryMuscle: "all",
  secondaryMuscle: "all",
  equipment: "all",
  difficulty: "all",
  pattern: "all",
  exerciseType: "all",
  unilateral: "all",
  bodyweight: "all",
  media: "all",
};

/** Curated alias search (Phase 2B): common alternative names and synonyms. */
const ALIASES: Readonly<Record<string, string[]>> = Object.freeze({
  "chest press": ["bench", "push"],
  bench: ["chest press", "press"],
  "overhead press": ["shoulder press", "press"],
  ohp: ["overhead", "shoulder press"],
  pecs: ["chest"],
  abs: ["core", "abdominis", "crunch", "plank"],
  lats: ["pull", "row", "latissimus"],
  glutes: ["glute", "hip"],
  arms: ["curl", "triceps", "biceps"],
  bike: ["cycle", "cycling"],
});

function searchMatches(exercise: ExerciseRecord, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (exercise.name.toLowerCase().includes(q)) return true;
  if (
    exercise.primaryMuscles.some((m) => m.includes(q)) ||
    exercise.secondaryMuscles.some((m) => m.includes(q)) ||
    (exercise.bodyPart ?? "").includes(q)
  ) {
    return true;
  }
  for (const [alias, targets] of Object.entries(ALIASES)) {
    if (alias === q) {
      return targets.some((t) => exercise.name.toLowerCase().includes(t));
    }
  }
  return false;
}

function slugLabel(slug: string): string {
  return slug
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const selectClass =
  "h-9 w-full rounded-md border border-border bg-card px-2.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent";

export function ExerciseLibrary() {
  const mounted = useMounted();
  const [loadState, setLoadState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [data, setData] = useState<LibraryData | null>(null);
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortOption>("az");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [mediaPanelOpen, setMediaPanelOpen] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [mediaStats, setMediaStats] = useState<{ cached: number; usageMb: number | null } | null>(null);

  const reload = useCallback(async () => {
    const repos = await getClientRepos();
    const loaded = await loadLibrary(repos);
    setData(loaded);
    setLoadState("ready");
    const { getMediaStats } = await import("@/lib/cache/media-manager");
    const stats = await getMediaStats(repos);
    setMediaStats({
      cached: stats.cachedReferenceCount,
      usageMb: stats.usageBytes !== null ? Math.round((stats.usageBytes / 1_048_576) * 10) / 10 : null,
    });
  }, []);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await reload();
      } catch (err) {
        console.error("[forme] load failed:", err);
        setLoadState("unavailable");
      }
    })();
  }, [mounted, reload]);

  const equipmentNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of data?.equipment ?? []) map.set(row.id, row.name);
    return map;
  }, [data]);

  const bodyParts = useMemo(() => {
    const parts = new Set<string>();
    for (const ex of data?.exercises ?? []) if (ex.bodyPart) parts.add(ex.bodyPart);
    return [...parts].sort().map((slug) => ({ value: slug, label: slugLabel(slug) }));
  }, [data]);

  const muscles = useMemo(() => {
    const set = new Set<string>();
    for (const ex of data?.exercises ?? []) {
      for (const m of ex.primaryMuscles) set.add(m);
      for (const m of ex.secondaryMuscles) set.add(m);
    }
    return [...set].sort().map((slug) => ({ value: slug, label: slugLabel(slug) }));
  }, [data]);

  const filtered = useMemo(() => {
    const all = data?.exercises ?? [];
    let list = all.filter((ex) => {
      if (!searchMatches(ex, filters.query)) return false;
      if (filters.category !== "all" && ex.category !== filters.category) return false;
      if (filters.difficulty !== "all" && ex.difficulty !== filters.difficulty) return false;
      if (filters.bodyPart !== "all" && ex.bodyPart !== filters.bodyPart) return false;
      if (filters.primaryMuscle !== "all" && !ex.primaryMuscles.includes(filters.primaryMuscle)) return false;
      if (filters.secondaryMuscle !== "all" && !ex.secondaryMuscles.includes(filters.secondaryMuscle)) return false;
      if (filters.equipment !== "all" && !ex.canonicalEquipmentIds.includes(filters.equipment)) return false;
      if (filters.pattern !== "all" && ex.movementPattern !== filters.pattern) return false;
      if (filters.exerciseType !== "all" && ex.exerciseType !== filters.exerciseType) return false;
      if (filters.unilateral === "yes" && ex.isUnilateral !== true) return false;
      if (filters.bodyweight === "yes" && ex.isBodyweight !== true) return false;
      if (filters.bodyweight === "loaded" && ex.isBodyweight === true) return false;
      return true;
    });
    if (filters.media === "available" && data) {
      list = list.filter((ex) => [...data.offlineMediaIds].some((key) => key.startsWith(`${ex.id}:`)));
    }
    switch (sort) {
      case "az":
        list = [...list].sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "za":
        list = [...list].sort((a, b) => b.name.localeCompare(a.name));
        break;
      case "difficulty": {
        const order = new Map([
          ["beginner", 0],
          ["intermediate", 1],
          ["advanced", 2],
        ]);
        list = [...list].sort(
          (a, b) =>
            (a.difficulty ? (order.get(a.difficulty) ?? 3) : 3) -
              (b.difficulty ? (order.get(b.difficulty) ?? 3) : 3) || a.name.localeCompare(b.name),
        );
        break;
      }
      case "recent":
        list = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        break;
      case "equipment":
        list = [...list].sort(
          (a, b) => a.equipmentSlugs.length - b.equipmentSlugs.length || a.name.localeCompare(b.name),
        );
        break;
    }
    return list;
  }, [data, filters, sort]);

  const setFilter = <K extends keyof LibraryFilters>(key: K, value: LibraryFilters[K]) => {
    setVisibleCount(PAGE_SIZE);
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const clearFilters = () => {
    setVisibleCount(PAGE_SIZE);
    setFilters(EMPTY_FILTERS);
    setSort("az");
  };

  const runBatchDownload = async () => {
    setBatchRunning(true);
    setBatchMessage(null);
    try {
      const repos = await getClientRepos();
      const { ensureGroupMediaCached } = await import("@/lib/cache/media-manager");
      const result = await ensureGroupMediaCached(
        repos,
        filtered.slice(0, visibleCount).map((e) => e.id),
      );
      setBatchMessage(
        result.failedCount === 0
          ? `Downloaded ${result.cachedCount} image(s) for the ${Math.min(filtered.length, visibleCount)} listed exercises — they now work offline.`
          : `Downloaded ${result.cachedCount} image(s); ${result.failedCount} failed (offline or blocked) — use retry later.`,
      );
      await reload();
    } catch (error) {
      setBatchMessage(error instanceof Error ? error.message : "Download failed.");
    } finally {
      setBatchRunning(false);
    }
  };

  const removeAllCached = async () => {
    setBatchRunning(true);
    setBatchMessage(null);
    try {
      const repos = await getClientRepos();
      const { removeAllMediaCache } = await import("@/lib/cache/media-manager");
      const removed = await removeAllMediaCache(repos);
      setBatchMessage(
        `Removed ${removed} cached image(s). Your workouts and history are untouched — images re-download on view.`,
      );
      await reload();
    } catch (error) {
      setBatchMessage(error instanceof Error ? error.message : "Cache removal failed.");
    } finally {
      setBatchRunning(false);
    }
  };

  if (!mounted || loadState === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading exercise library">
        <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      </div>
    );
  }

  if (loadState === "unavailable") {
    return (
      <EmptyState
        icon={TriangleAlert}
        title="Storage unavailable"
        description="IndexedDB is unavailable in this browser context, so the exercise library cannot be loaded."
      />
    );
  }

  const status = data!.status;
  const visible = filtered.slice(0, visibleCount);
  const filtersActive = Object.values(filters).some((v) => v !== "all" && v !== "");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Library"
        title="Exercises"
        description={
          status.imported
            ? `${status.exerciseCount.toLocaleString("en")} exercises stored on this device — browsable offline, with images cached on first view.`
            : "The offline exercise catalogue that powers plans and tracking. Import it once, browse it forever."
        }
      />

      <CatalogueImportCard status={status} onImported={() => void reload()} />

      {status.imported ? (
        <>
          {/* Search + filters */}
          <Card>
            <CardContent className="space-y-3 pt-6">
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="search"
                  value={filters.query}
                  onChange={(e) => setFilter("query", e.target.value)}
                  placeholder="Search by name, muscle or equipment…"
                  aria-label="Search exercises"
                  className="h-9 w-full rounded-md border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                <select
                  aria-label="Filter by category"
                  className={selectClass}
                  value={filters.category}
                  onChange={(e) => setFilter("category", e.target.value as ExerciseCategory | "all")}
                >
                  <option value="all">All categories</option>
                  {(Object.keys(CATEGORY_LABELS) as ExerciseCategory[]).map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by body part"
                  className={selectClass}
                  value={filters.bodyPart}
                  onChange={(e) => setFilter("bodyPart", e.target.value)}
                >
                  <option value="all">All body parts</option>
                  {bodyParts.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by primary muscle"
                  className={selectClass}
                  value={filters.primaryMuscle}
                  onChange={(e) => setFilter("primaryMuscle", e.target.value)}
                >
                  <option value="all">All primary muscles</option>
                  {muscles.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by secondary muscle"
                  className={selectClass}
                  value={filters.secondaryMuscle}
                  onChange={(e) => setFilter("secondaryMuscle", e.target.value)}
                >
                  <option value="all">All secondary muscles</option>
                  {muscles.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by equipment"
                  className={selectClass}
                  value={filters.equipment}
                  onChange={(e) => setFilter("equipment", e.target.value)}
                >
                  <option value="all">All equipment</option>
                  {(data?.equipment ?? []).map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by difficulty"
                  className={selectClass}
                  value={filters.difficulty}
                  onChange={(e) => setFilter("difficulty", e.target.value)}
                >
                  <option value="all">All difficulties</option>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {slugLabel(d)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by movement pattern"
                  className={selectClass}
                  value={filters.pattern}
                  onChange={(e) => setFilter("pattern", e.target.value)}
                >
                  <option value="all">All movement patterns</option>
                  {PATTERN_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by exercise type"
                  className={selectClass}
                  value={filters.exerciseType}
                  onChange={(e) => setFilter("exerciseType", e.target.value)}
                >
                  <option value="all">All exercise types</option>
                  <option value="compound_strength">Compound strength</option>
                  <option value="isolation_strength">Isolation strength</option>
                  <option value="stretch">Stretch</option>
                  <option value="cardio">Cardio</option>
                  <option value="mobility">Mobility</option>
                  <option value="other">Other</option>
                </select>
                <select
                  aria-label="Filter by laterality"
                  className={selectClass}
                  value={filters.unilateral}
                  onChange={(e) => setFilter("unilateral", e.target.value as LibraryFilters["unilateral"])}
                >
                  <option value="all">Unilateral & bilateral</option>
                  <option value="yes">Unilateral only</option>
                </select>
                <select
                  aria-label="Filter by load"
                  className={selectClass}
                  value={filters.bodyweight}
                  onChange={(e) => setFilter("bodyweight", e.target.value as LibraryFilters["bodyweight"])}
                >
                  <option value="all">Any load</option>
                  <option value="yes">Bodyweight only</option>
                  <option value="loaded">Externally loaded</option>
                </select>
                <select
                  aria-label="Filter by offline availability"
                  className={selectClass}
                  value={filters.media}
                  onChange={(e) => setFilter("media", e.target.value as LibraryFilters["media"])}
                >
                  <option value="all">All media states</option>
                  <option value="available">Images available offline</option>
                </select>
                <select
                  aria-label="Sort exercises"
                  className={selectClass}
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortOption)}
                >
                  <option value="az">Sort: A–Z</option>
                  <option value="za">Sort: Z–A</option>
                  <option value="difficulty">Sort: difficulty</option>
                  <option value="recent">Sort: recently added</option>
                  <option value="equipment">Sort: equipment requirements</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p aria-live="polite" className="text-xs text-muted-foreground">
                  Showing {visible.length.toLocaleString("en")} of {filtered.length.toLocaleString("en")} exercises
                </p>
                {filtersActive || sort !== "az" ? (
                  <Button variant="ghost" size="sm" onClick={clearFilters}>
                    Reset
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Media manager */}
          <Card>
            <CardContent className="space-y-3 pt-4">
              <button
                type="button"
                className="text-sm font-medium text-accent"
                aria-expanded={mediaPanelOpen}
                onClick={() => setMediaPanelOpen((v) => !v)}
              >
                Media & offline availability {mediaPanelOpen ? "▲" : "▼"}
              </button>
              {mediaPanelOpen ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    {mediaStats
                      ? `${mediaStats.cached.toLocaleString("en")} image(s) marked available offline · approx. storage used by FORME: ${mediaStats.usageMb !== null ? `${mediaStats.usageMb} MB` : "unknown"}`
                      : "Loading cache facts…"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Images download automatically when you view an exercise. Downloading a group
                    below pre-caches the listed exercises for offline use — never the whole library.
                    Removing cached images never touches your workout history.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void runBatchDownload()}
                      disabled={batchRunning || filtered.length === 0}
                    >
                      {batchRunning ? (
                        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                      ) : (
                        <WifiOff aria-hidden="true" className="size-4" />
                      )}
                      Download listed ({Math.min(filtered.length, visibleCount)})
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => void runBatchDownload()} disabled={batchRunning}>
                      Retry failed
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => void removeAllCached()} disabled={batchRunning}>
                      Remove all cached images
                    </Button>
                  </div>
                  {batchMessage ? (
                    <p aria-live="polite" className="text-sm text-muted-foreground">
                      {batchMessage}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Result list */}
          {filtered.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No exercises match"
              description="Nothing in the catalogue matches the current filters."
              action={
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Reset filters
                </Button>
              }
            />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((ex) => {
                const thumbnail = data?.thumbnails.get(ex.id);
                const offline =
                  thumbnail !== undefined &&
                  [...(data?.offlineMediaIds ?? [])].some((key) => key.startsWith(`${ex.id}:`));
                const equipment =
                  ex.canonicalEquipmentIds.length > 0
                    ? ex.canonicalEquipmentIds
                        .map((id) => equipmentNames.get(id) ?? slugLabel(id.replace(/^cat:/, "")))
                        .join(", ")
                    : ex.isBodyweight
                      ? "Bodyweight"
                      : null;
                const muscles = ex.primaryMuscles.slice(0, 2).map(slugLabel).join(", ");
                const line = [ex.bodyPart ? slugLabel(ex.bodyPart) : null, muscles || null, equipment]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <Link
                    key={ex.id}
                    href={`/exercises/${encodeURIComponent(ex.slug)}` as Route}
                    className="block rounded-lg border border-border bg-card transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <div className="flex gap-3 p-3">
                      <div className="relative size-16 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                        {thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element -- raw asset served by the SW media cache
                          <img src={thumbnail} alt="" loading="lazy" className="size-full object-contain" />
                        ) : (
                          <div className="flex size-full items-center justify-center text-muted-foreground" aria-hidden="true">
                            <ImageOff className="size-5" />
                          </div>
                        )}
                        {offline ? (
                          <span className="absolute bottom-0 right-0 rounded-tl-md bg-accent px-1" title="Available offline">
                            <WifiOff aria-hidden="true" className="size-3 text-accent-foreground" />
                          </span>
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-sm font-medium">{ex.name}</p>
                          <Badge variant="accent">{CATEGORY_LABELS[ex.category]}</Badge>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{line || "—"}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {ex.difficulty ? <Badge variant="outline">{slugLabel(ex.difficulty)}</Badge> : null}
                          {ex.movementPattern ? (
                            <Badge variant="outline">{slugLabel(ex.movementPattern)}</Badge>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {filtered.length > visibleCount ? (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}>
                Show more ({(filtered.length - visibleCount).toLocaleString("en")} remaining)
              </Button>
            </div>
          ) : null}
        </>
      ) : null}

      {/* Attribution — required wherever RepDB data is used. */}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Exercise data{status.imported ? " & images" : ""}:{" "}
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

      {loadState === "ready" && !status.imported ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CircleAlert aria-hidden="true" className="size-4" />
          The library is empty until you import the catalogue above.
        </p>
      ) : null}
    </div>
  );
}
