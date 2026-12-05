/**
 * FORME TEST FIXTURE — update-lifecycle simulator (NOT a production asset).
 *
 * Served only during Playwright e2e runs, through the FORME_E2E-gated route
 * handler `src/app/sw-update-simulator.js/route.ts` (404 in production).
 * Registering this script for the existing "/" scope runs the spec's update
 * algorithm on that registration; with `skipWaiting: false` the new worker
 * WAITS — exactly like a deployment. It deliberately has NO fetch handler, so
 * it never intercepts requests. See tests/e2e/pwa.spec.ts → "update lifecycle".
 */

const SKIP_WAITING = "SKIP_WAITING";

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === SKIP_WAITING) {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
