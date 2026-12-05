/**
 * Storage protection service — typed visibility into browser storage.
 *
 * Principles (see DEVELOPMENT_GUIDELINES.md):
 * - Persistence requests are BEST-EFFORT. `navigator.storage.persist()` can be
 *   refused by the browser at any time; FORME must keep working regardless and
 *   never claims persistence is guaranteed.
 * - This service NEVER deletes user data. There is no "free up space" logic
 *   here, by design. Exercise image cache and personal records are reported
 *   separately so a future cleanup (explicit user action only) can target
 *   cache entries without ever touching records.
 * - Every API degrades gracefully on unsupported browsers.
 */

export interface StorageSupport {
  indexedDb: boolean;
  /** navigator.storage.persist / persisted available. */
  persistentStorage: boolean;
  /** navigator.storage.estimate available. */
  storageEstimate: boolean;
}

export type PersistenceState = "granted" | "denied" | "unsupported" | "unknown";

export interface StorageEstimateInfo {
  usageBytes: number | null;
  quotaBytes: number | null;
}

export interface StorageStatus {
  support: StorageSupport;
  persisted: PersistenceState;
  estimate: StorageEstimateInfo | null;
}

export function detectStorageSupport(): StorageSupport {
  if (typeof navigator === "undefined") {
    return { indexedDb: false, persistentStorage: false, storageEstimate: false };
  }
  const storageApi = navigator.storage;
  return {
    indexedDb: typeof indexedDB !== "undefined",
    persistentStorage:
      typeof storageApi?.persist === "function" && typeof storageApi?.persisted === "function",
    storageEstimate: typeof storageApi?.estimate === "function",
  };
}

/** Current persistence + usage state (never throws — unsupported → graceful). */
export async function getStorageStatus(): Promise<StorageStatus> {
  const support = detectStorageSupport();
  const status: StorageStatus = {
    support,
    persisted: support.persistentStorage ? "unknown" : "unsupported",
    estimate: null,
  };

  if (support.persistentStorage) {
    try {
      status.persisted = (await navigator.storage.persisted()) ? "granted" : "denied";
    } catch {
      status.persisted = "unknown";
    }
  }

  if (support.storageEstimate) {
    try {
      const estimate = await navigator.storage.estimate();
      status.estimate = {
        usageBytes: typeof estimate.usage === "number" ? estimate.usage : null,
        quotaBytes: typeof estimate.quota === "number" ? estimate.quota : null,
      };
    } catch {
      status.estimate = null;
    }
  }

  return status;
}

/**
 * Request persistent storage (explicit user action, e.g. a Settings button).
 * Returns the resulting state; "denied" is a NORMAL outcome — browsers refuse
 * based on engagement heuristics and FORME must not treat that as an error.
 */
export async function requestPersistentStorage(): Promise<PersistenceState> {
  const support = detectStorageSupport();
  if (!support.persistentStorage) return "unsupported";
  try {
    const granted = await navigator.storage.persist();
    return granted ? "granted" : "denied";
  } catch {
    return "unknown";
  }
}

/** True when the error is a storage-quota failure (used by write paths to surface an explicit message). */
export function isQuotaExceededError(error: unknown): boolean {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    return (
      error.name === "QuotaExceededError" ||
      // Legacy Chromium code 22 / Firefox NS_ERROR_DOM_QUOTA_REACHED.
      (error.name === "QuotaExceeded" ) ||
      (error as { code?: number }).code === 22
    );
  }
  const name = (error as { name?: string } | null)?.name;
  return name === "QuotaExceededError" || name === "QuotaExceeded";
}
