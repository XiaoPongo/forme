/**
 * FORME HTTP cache policy — the single source of truth for what the service
 * worker is allowed to cache. `src/app/sw.ts` is built from these constants;
 * this file is the documentation and the code in one place.
 *
 * Principles:
 * - The app shell (layout + navigation + assets) must work offline after the
 *   first visit; data correctness must never be sacrificed for caching.
 * - User records NEVER pass through the HTTP cache. All user data lives in
 *   IndexedDB (Dexie) and is sent nowhere — there is no server-side user API.
 * - Navigations are NETWORK-FIRST: users always get fresh pages when online;
 *   the cache is only the offline fallback. Update deployments therefore never
 *   strand users on a stale shell.
 * - Immutable hashed build output (/_next/static) is CACHE-FIRST (safe: URLs
 *   change with content).
 * - Caches are versioned (`-v1` suffixes) and bounded (entry caps + expiry +
 *   purgeOnQuotaError).
 */

/** Document navigations: network-first with a 3s timeout, then cache, then offline fallback. */
export const PAGES_CACHE_NAME = "forme-pages-v1";
export const PAGES_MAX_ENTRIES = 32;
export const PAGES_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days
export const PAGES_NETWORK_TIMEOUT_SECONDS = 3;

/** Catalogue/exercise media (future RepDB images): cache-first, bounded. */
export const MEDIA_CACHE_NAME = "forme-media-v1";
export const MEDIA_MAX_ENTRIES = 1500;
export const MEDIA_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

/** Master cache prefix (Serwist `cacheId`) — allows bulk cleanup of old versions. */
export const FORME_CACHE_ID = "forme";

import { REPODB_SOURCE } from "@/core/constants/repdb";

/**
 * Catalogue media assets (RepDB exercise images): only requests under the
 * dataset's published images base are treated as media. The service worker
 * serves them CACHE-FIRST from `forme-media-v1`; the app pre-warms the same
 * cache on exercise views and records the fact in `exerciseMedia
 * .localCacheKey` (see lib/cache/media-cache.ts).
 */
export function isCatalogueMediaUrl(url: URL): boolean {
  let base: URL;
  try {
    base = new URL(REPODB_SOURCE.imagesBaseUrl);
  } catch {
    return false;
  }
  return (
    url.origin === base.origin &&
    url.pathname.startsWith(base.pathname) &&
    url.pathname.includes("/images/")
  );
}

/**
 * URLs that must NEVER be served from a runtime cache by the shell worker.
 * (User-data APIs would be listed here; FORME currently has none — user data
 * is IndexedDB-only. Kept as an explicit, tested contract for the future.)
 */
export const NEVER_CACHE_PATHS: readonly string[] = [
  "/serwist/sw.js",
  "/api/",
];
