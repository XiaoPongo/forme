import type { FormeRepositories } from "@/lib/repositories";
import { MEDIA_CACHE_NAME } from "@/lib/cache/cache-policy";

/**
 * Lazy offline caching of exercise media (Phase 2).
 *
 * Workflow (see modules/exercises/README.md): when a user opens an exercise,
 * every image asset of that exercise is downloaded INTO the media cache
 * (`forme-media-v1`) and the fact is recorded in `exerciseMedia.localCacheKey`.
 * The service worker serves the same cache cache-first (see sw.ts), so the
 * image stays available offline after the first view.
 *
 * Contract:
 * - Cache key = the resolved remote URL (matches the SW runtime route, so the
 *   app and the worker share one bounded cache instead of duplicating assets).
 * - `localCacheKey` is written ONLY after a successful `cache.put`; a failed
 *   fetch never poisons the record (and a stale key with an evicted cache
 *   entry is cleared, so the indicator stays truthful).
 * - Never throws: per-asset failures (offline, CORS, storage) are reported in
 *   the outcome list — the exercise view still renders with online images.
 * - The cache is bounded by the shared policy constants (1500 entries,
 *   180 days, purgeOnQuotaError — see lib/cache/cache-policy.ts).
 */

export interface MediaCacheOutcome {
  mediaId: string;
  variant: string;
  remoteUrl: string;
  /** True when the asset is present in the media cache after this call. */
  cached: boolean;
  /** True when no fetch was needed (already present in the cache). */
  alreadyCached: boolean;
  /** Null on success; a short failure reason otherwise. */
  error: string | null;
}

export interface MediaCacheResult {
  exerciseId: string;
  /** How many assets are now cached after this call. */
  cachedCount: number;
  /** How many assets were fetched during this call (0 = all already cached). */
  fetchedCount: number;
  outcomes: MediaCacheOutcome[];
}

export interface EnsureMediaCachedOptions {
  /** Injectable for tests. */
  fetchImpl?: typeof fetch;
  /** Injectable for tests (jsdom has no CacheStorage). */
  cacheStorage?: CacheStorage;
}

/**
 * Ensure every image of the given exercise is present in the offline media
 * cache and marked as such in IndexedDB. Videos are ignored for now (the
 * RepDB free tier publishes images only).
 */
export async function ensureExerciseMediaCached(
  repos: Pick<FormeRepositories, "exercises">,
  exerciseId: string,
  options: EnsureMediaCachedOptions = {},
): Promise<MediaCacheResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const storage = options.cacheStorage ?? globalThis.caches;

  const media = await repos.exercises.listMedia(exerciseId);
  const outcomes: MediaCacheOutcome[] = [];

  if (!storage) {
    for (const row of media) {
      if (row.kind !== "image") continue;
      outcomes.push({
        mediaId: row.id,
        variant: row.variant,
        remoteUrl: row.remoteUrl,
        cached: false,
        alreadyCached: false,
        error: "Cache Storage is unavailable in this browser context",
      });
    }
    return { exerciseId, cachedCount: 0, fetchedCount: 0, outcomes };
  }

  let cache: Cache;
  try {
    cache = await storage.open(MEDIA_CACHE_NAME);
  } catch (error) {
    const reason = `media cache could not be opened: ${String((error as Error)?.message ?? error)}`;
    for (const row of media) {
      if (row.kind !== "image") continue;
      outcomes.push({
        mediaId: row.id,
        variant: row.variant,
        remoteUrl: row.remoteUrl,
        cached: false,
        alreadyCached: false,
        error: reason,
      });
    }
    return { exerciseId, cachedCount: 0, fetchedCount: 0, outcomes };
  }

  let fetchedCount = 0;
  for (const row of media) {
    if (row.kind !== "image") continue;
    // The cache key IS the remote URL (shared with the SW runtime route).
    const key = row.remoteUrl;
    try {
      const existing = await cache.match(key);
      if (existing) {
        // Present in the cache — make sure the DB knows (the SW route may have
        // cached it before this module ever ran).
        if (row.localCacheKey !== key) {
          await repos.exercises.setMediaCacheKey(row.id, key);
        }
        outcomes.push({
          mediaId: row.id,
          variant: row.variant,
          remoteUrl: row.remoteUrl,
          cached: true,
          alreadyCached: true,
          error: null,
        });
        continue;
      }

      if (row.localCacheKey !== null) {
        // The DB claims it is cached but the entry is gone (evicted/cleared) —
        // clear the stale indicator before retrying the download.
        await repos.exercises.setMediaCacheKey(row.id, null);
      }

      const response = await fetchImpl(row.remoteUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      await cache.put(key, response);
      await repos.exercises.setMediaCacheKey(row.id, key);
      fetchedCount += 1;
      outcomes.push({
        mediaId: row.id,
        variant: row.variant,
        remoteUrl: row.remoteUrl,
        cached: true,
        alreadyCached: false,
        error: null,
      });
    } catch (error) {
      outcomes.push({
        mediaId: row.id,
        variant: row.variant,
        remoteUrl: row.remoteUrl,
        cached: false,
        alreadyCached: false,
        error: String((error as Error)?.message ?? error),
      });
    }
  }

  return {
    exerciseId,
    cachedCount: outcomes.filter((o) => o.cached).length,
    fetchedCount,
    outcomes,
  };
}
