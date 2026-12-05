/**
 * Safe localStorage access.
 *
 * localStorage holds ONLY ephemeral client preferences (see
 * `core/constants/storage.ts`). This wrapper is the single touchpoint: it
 * guards against SSR (no window), privacy mode failures and JSON corruption,
 * and is used as the storage backend for Zustand's `persist` middleware.
 */

export interface SafeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const safeLocalStorage: SafeStorage = {
  getItem(key) {
    try {
      if (typeof window === "undefined") return null;
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      if (typeof window === "undefined") return;
      window.localStorage.setItem(key, value);
    } catch {
      // Quota exceeded or storage blocked — preference loss is acceptable for
      // ephemeral prefs; durable data lives in IndexedDB.
    }
  },
  removeItem(key) {
    try {
      if (typeof window === "undefined") return;
      window.localStorage.removeItem(key);
    } catch {
      // ignore — same rationale as setItem
    }
  },
};

/** Read and parse a JSON value; returns null when absent or malformed. */
export function readJsonFromStorage<T>(key: string): T | null {
  const raw = safeLocalStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
