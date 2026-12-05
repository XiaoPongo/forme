import type { FormeRepositories } from "@/lib/repositories";
import { MEDIA_CACHE_NAME } from "@/lib/cache/cache-policy";
import { ensureExerciseMediaCached } from "@/lib/cache/media-cache";

/**
 * Media manager (Phase 2B): user-controlled bulk download, removal and cache
 * facts for exercise media. Rules:
 * - NEVER downloads the whole library automatically — groups are explicit.
 * - Never touches personal workout records when clearing media: only Cache
 *   Storage entries and the `localCacheKey` reference field are affected.
 * - Approximate storage usage comes from navigator.storage.estimate() (the
 *   browser's own accounting — honest, no invented numbers).
 */

export interface MediaStats {
  /** Exercise media rows marked as cached in the DB. */
  cachedReferenceCount: number;
  /** Estimated total storage used by the origin (all caches + IDB), bytes. */
  usageBytes: number | null;
  quotaBytes: number | null;
}

export async function getMediaStats(repos: Pick<FormeRepositories, "exercises">): Promise<MediaStats> {
  const exercises = await repos.exercises.list({ includeDeprecated: true });
  const cachedReferenceCount = (
    await Promise.all(exercises.map((ex) => repos.exercises.listMedia(ex.id)))
  ).flat().filter((m) => m.localCacheKey !== null).length;

  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      usageBytes = estimate.usage ?? null;
      quotaBytes = estimate.quota ?? null;
    } catch {
      // estimate unsupported — stay null (UI hides the row)
    }
  }
  return { cachedReferenceCount, usageBytes, quotaBytes };
}

export interface BatchResult {
  exercisesRequested: number;
  cachedCount: number;
  failedCount: number;
  failures: Array<{ exerciseId: string; reason: string }>;
}

/**
 * Download media for a group of exercises (a filter result, a body part…).
 * Runs with limited concurrency so the UI stays responsive; per-asset
 * failures are collected (retry = call again, already-cached are skipped).
 */
export async function ensureGroupMediaCached(
  repos: Pick<FormeRepositories, "exercises">,
  exerciseIds: readonly string[],
  concurrency = 4,
): Promise<BatchResult> {
  const queue = [...exerciseIds];
  let cachedCount = 0;
  const failures: BatchResult["failures"] = [];

  const worker = async () => {
    while (queue.length > 0) {
      const id = queue.shift();
      if (!id) return;
      try {
        const result = await ensureExerciseMediaCached(repos, id);
        cachedCount += result.cachedCount;
        for (const outcome of result.outcomes) {
          if (!outcome.cached && outcome.error) {
            failures.push({ exerciseId: id, reason: outcome.error });
          }
        }
      } catch (error) {
        failures.push({
          exerciseId: id,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, () => worker());
  await Promise.all(workers);

  return {
    exercisesRequested: exerciseIds.length,
    cachedCount,
    failedCount: failures.length,
    failures,
  };
}

/** Remove cached images for one exercise (cache entries + DB reference). */
export async function removeExerciseMedia(
  repos: Pick<FormeRepositories, "exercises">,
  exerciseId: string,
): Promise<number> {
  const media = await repos.exercises.listMedia(exerciseId);
  let removed = 0;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    for (const row of media) {
      if (row.localCacheKey === null) continue;
      const deleted = await cache.delete(row.localCacheKey);
      await repos.exercises.setMediaCacheKey(row.id, null);
      if (deleted) removed += 1;
    }
  } catch {
    // Cache Storage unavailable — still clear the (now stale) references.
    for (const row of media) {
      if (row.localCacheKey !== null) {
        await repos.exercises.setMediaCacheKey(row.id, null);
      }
    }
  }
  return removed;
}

/** Remove ALL cached exercise media. Personal records are never touched. */
export async function removeAllMediaCache(
  repos: Pick<FormeRepositories, "exercises">,
): Promise<number> {
  const exercises = await repos.exercises.list({ includeDeprecated: true });
  let removed = 0;
  for (const ex of exercises) {
    removed += await removeExerciseMedia(repos, ex.id);
  }
  return removed;
}
