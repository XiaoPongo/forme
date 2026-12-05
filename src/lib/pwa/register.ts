/**
 * Service worker registration and update handling (browser side).
 *
 * The service worker itself is compiled by Serwist from `src/app/sw.ts` and
 * served at `/serwist/sw.js`. The update contract between this file and the
 * worker:
 *
 * 1. A newly downloaded worker installs and WAITS (`skipWaiting: false` in sw.ts).
 * 2. The UI surfaces a non-blocking banner; "Later" dismisses it — the worker
 *    stays `waiting` and the app keeps running the current version. No timer,
 *    no forced reload: the update is genuinely deferred.
 * 3. "Reload" posts `SKIP_WAITING` to the waiting worker, it activates, claims
 *    clients, and `controllerchange` fires — the page reloads EXACTLY ONCE.
 * 4. First installation claims clients WITHOUT any reload (a reload loop on
 *    first visit would be a bug).
 * - Registration is production-only; failures are logged, never thrown.
 */

export const SW_URL = "/serwist/sw.js";

export interface RegisterOptions {
  swUrl?: string;
  onSuccess?: (registration: ServiceWorkerRegistration) => void;
  onUpdate?: (registration: ServiceWorkerRegistration) => void;
}

export function isServiceWorkerSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator;
}

/**
 * Register the service worker for the whole app scope. Resolves to null when
 * unsupported, disabled (dev), or the registration fails.
 */
export async function registerServiceWorker(options: RegisterOptions = {}): Promise<ServiceWorkerRegistration | null> {
  if (!isServiceWorkerSupported()) return null;
  if (process.env.NODE_ENV !== "production") return null;

  try {
    const registration = await navigator.serviceWorker.register(options.swUrl ?? SW_URL, {
      scope: "/",
    });

    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        // A new worker finished installing while an old one controls the page
        // → an update is waiting for user approval; surface the banner.
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          options.onUpdate?.(registration);
        }
      });
    });

    if (registration.active && !navigator.serviceWorker.controller) {
      // First install: the active worker took over without a controller.
      options.onSuccess?.(registration);
    }

    return registration;
  } catch (error) {
    console.warn("[pwa] service worker registration failed", error);
    return null;
  }
}

/** The worker a pending update would activate (null while nothing is waiting). */
export function getWaitingWorker(registration: ServiceWorkerRegistration | null): ServiceWorker | null {
  if (!registration) return null;
  return registration.waiting ?? null;
}

/**
 * Tell a WAITING worker to activate. Deliberately only targets `waiting` —
 * messaging an installing worker would skip the user's approval window.
 * The page reload happens via `controllerchange` (reloadOnControllerChange).
 */
export function applyPendingUpdate(registration: ServiceWorkerRegistration | null): boolean {
  const worker = getWaitingWorker(registration);
  if (!worker) return false;
  worker.postMessage({ type: "SKIP_WAITING" });
  return true;
}

/**
 * Reload the page EXACTLY ONCE when an update takes control.
 *
 * Guards:
 * - First install also fires `controllerchange` (null → worker). That must NOT
 *   reload: the marker below is only armed when the page was already being
 *   controlled at mount time (i.e. this page belongs to an older worker that
 *   is about to be replaced).
 * - `reloadRequested` prevents double reloads if the event fires twice.
 */
export function reloadOnControllerChange(): void {
  if (!isServiceWorkerSupported()) return;
  let pageWasControlledAtMount = navigator.serviceWorker.controller !== null;
  let reloadRequested = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!pageWasControlledAtMount) {
      // First install claiming control — adopt it silently, no reload.
      pageWasControlledAtMount = true;
      return;
    }
    if (reloadRequested) return;
    reloadRequested = true;
    window.location.reload();
  });
}

/** Test/diagnostics helper: is a worker controlling this page? */
export function hasControllingWorker(): boolean {
  return isServiceWorkerSupported() && navigator.serviceWorker.controller !== null;
}
