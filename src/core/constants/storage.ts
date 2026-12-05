/**
 * localStorage keys. Only *ephemeral client preferences* live here:
 * - things that must be available before IndexedDB opens (theme before first paint);
 * - transient wizard state (onboarding step position).
 *
 * Durable user data (profiles, settings, records) is persisted in IndexedDB —
 * see DEVELOPMENT_GUIDELINES.md for the storage decision rules.
 */

export const STORAGE_KEYS = {
  /** Zustand `persist` store for client preferences (theme, …). */
  preferences: "forme.preferences.v1",
  /** Zustand `persist` store for onboarding wizard progress. */
  onboarding: "forme.onboarding.v1",
} as const;
