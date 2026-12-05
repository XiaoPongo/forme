import "client-only";

/**
 * Browser-side repository accessor. UI components dynamically import this so
 * Dexie (and IndexedDB) is never touched during SSR/pre-rendering — pages
 * render skeletons first and hydrate their data after mount.
 */
export async function getClientRepos() {
  const { createFormeRepositories } = await import("@/lib/repositories");
  const { getDb } = await import("@/lib/db/dexie");
  return createFormeRepositories(getDb());
}
