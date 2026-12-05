/// <reference lib="webworker" />
import { CacheFirst, ExpirationPlugin, NetworkFirst, Serwist } from "serwist";
import { defaultCache } from "@serwist/turbopack/worker";
import {
  FORME_CACHE_ID,
  isCatalogueMediaUrl,
  MEDIA_CACHE_NAME,
  MEDIA_MAX_AGE_SECONDS,
  MEDIA_MAX_ENTRIES,
  PAGES_CACHE_NAME,
  PAGES_MAX_AGE_SECONDS,
  PAGES_MAX_ENTRIES,
  PAGES_NETWORK_TIMEOUT_SECONDS,
} from "../lib/cache/cache-policy";

/**
 * FORME service worker (compiled by Serwist's Turbopack pipeline and served at
 * `/serwist/sw.js`). `self.__SW_MANIFEST` is replaced at build time with the
 * precache manifest (static build output + public assets + the offline page).
 *
 * Update lifecycle (see lib/pwa/register.ts for the client side):
 * - `skipWaiting: false` — a newly downloaded worker installs and then WAITS.
 *   It activates only after the user approves the update (the page posts a
 *   `SKIP_WAITING` message) or after every tab has been closed naturally.
 * - `clientsClaim: true` — safe here: claiming matters only on activation.
 *   On FIRST install it lets the fresh worker take control without any reload;
 *   on updates the worker activates only via the explicit SKIP_WAITING message,
 *   after which the page reloads exactly once (see reloadOnControllerChange).
 *
 * Strategy summary (see lib/cache/cache-policy.ts):
 * - Precache: immutable build assets + public icons + /~offline fallback page.
 * - Navigations: NETWORK-FIRST — fresh pages when online; cached page when
 *   offline; /~offline when the URL was never visited. No defaultCache route
 *   matches document navigations (verified: defaultCache matchers target fonts,
 *   images, /_next/static, /_next/image and data/API URLs only), so this route
 *   owns page requests and the cache is not shadowed.
 * - Everything else: Serwist's Next.js-appropriate defaults (CacheFirst for
 *   hashed static assets, SWR for images/fonts, NetworkFirst for data assets).
 * - Non-GET and user data are never cached (there is no user-data HTTP API).
 */
declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (import("serwist").PrecacheEntry | string)[] | undefined;
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  cacheId: FORME_CACHE_ID,
  runtimeCaching: [
    {
      // Catalogue media (RepDB exercise images): CACHE-FIRST — immutable
      // assets keyed by their URL. This route MUST precede `defaultCache`:
      // Serwist's defaults match cross-origin images generally, and the first
      // matching route wins — RepDB images would otherwise land in the
      // generic image cache instead of `forme-media-v1` and never be served
      // offline. The app pre-warms this exact cache on exercise views
      // (lib/cache/media-cache.ts) and records localCacheKey.
      matcher: ({ request, url }) => request.method === "GET" && isCatalogueMediaUrl(url),
      handler: new CacheFirst({
        cacheName: MEDIA_CACHE_NAME,
        plugins: [
          new ExpirationPlugin({
            maxEntries: MEDIA_MAX_ENTRIES,
            maxAgeSeconds: MEDIA_MAX_AGE_SECONDS,
            purgeOnQuotaError: true,
          }),
        ],
      }),
    },
    ...defaultCache,
    {
      matcher: ({ request, url }) =>
        request.method === "GET" &&
        request.mode === "navigate" &&
        !url.pathname.startsWith("/serwist/"),
      handler: new NetworkFirst({
        cacheName: PAGES_CACHE_NAME,
        networkTimeoutSeconds: PAGES_NETWORK_TIMEOUT_SECONDS,
        plugins: [
          new ExpirationPlugin({
            maxEntries: PAGES_MAX_ENTRIES,
            maxAgeSeconds: PAGES_MAX_AGE_SECONDS,
            purgeOnQuotaError: true,
          }),
        ],
      }),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: "/~offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

/**
 * User-controlled updates: the client sends `{ type: "SKIP_WAITING" }` when the
 * user presses "Reload" on the update banner (applied immediately) or on a
 * later visit. Without an explicit skipWaiting the browser keeps the new
 * worker in `waiting` until all pages are closed — a genuine deferral.
 */
self.addEventListener("message", (event) => {
  const data: unknown = (event as ExtendableMessageEvent).data;
  if (
    typeof data === "object" &&
    data !== null &&
    (data as { type?: unknown }).type === "SKIP_WAITING"
  ) {
    void self.skipWaiting();
  }
});

// Cache names are versioned (see lib/cache/cache-policy.ts); old FORME caches
// from previous deployments are purged by their new versioned names on first
// use, so no legacy cleanup call is needed here.
serwist.addEventListeners();
