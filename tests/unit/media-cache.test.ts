import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFormeDatabase, FormeDatabase } from "@/lib/db/dexie";
import { createFormeRepositories, type FormeRepositories } from "@/lib/repositories";
import type { ExerciseCatalogueInput } from "@/core/types/exercise";
import { REPODB_MEDIA_ATTRIBUTION } from "@/core/constants/repdb";
import {
  ensureExerciseMediaCached,
  type MediaCacheOutcome,
} from "@/lib/cache/media-cache";

/**
 * Phase 2 lazy media caching: images are fetched into `forme-media-v1` on
 * first view, `localCacheKey` records the fact, and every failure is
 * non-fatal. The CacheStorage mock is a plain Map (jsdom has none).
 */

let counter = 0;

function entry(overrides: Partial<ExerciseCatalogueInput> = {}): ExerciseCatalogueInput {
  return {
    name: "Ab Wheel Rollout",
    slug: "ab-wheel-rollout",
    description: "A core exercise.",
    category: "strength",
    forceType: "pull",
    mechanic: "compound",
    difficulty: "intermediate",
    bodyPart: "core",
    primaryMuscles: ["rectus_abdominis"],
    secondaryMuscles: [],
    equipmentSlugs: ["ab_wheel"],
    goals: ["hypertrophy"],
    tags: [],
    instructions: ["Kneel and hold the wheel."],
    isUnilateral: false,
    isBodyweight: false,
    movementPattern: null,
    exerciseType: "compound_strength",
    impactLevel: null,
    progressionFamily: null,
    sourceMeta: null,
    source: "repdb",
    sourceId: "ab-wheel-rollout",
    sourceLicense: "RepDB Free Tier License (v1.0)",
    media: [
      {
        kind: "image",
        variant: "start",
        remoteUrl: "https://cdn.example.com/ab-wheel-start.webp",
        mimeType: "image/webp",
        attribution: REPODB_MEDIA_ATTRIBUTION,
      },
      {
        kind: "image",
        variant: "peak",
        remoteUrl: "https://cdn.example.com/ab-wheel-peak.webp",
        mimeType: "image/webp",
        attribution: REPODB_MEDIA_ATTRIBUTION,
      },
    ],
    ...overrides,
  };
}

class MemoryCacheStorage {
  private stores = new Map<string, Map<string, Response>>();

  async open(name: string): Promise<Cache> {
    const store = this.stores.get(name) ?? new Map<string, Response>();
    this.stores.set(name, store);
    const keyOf = (request: RequestInfo | URL): string =>
      typeof request === "string" ? request : request instanceof URL ? request.toString() : request.url;
    return {
      match: async (request: RequestInfo | URL) => store.get(keyOf(request)) ?? undefined,
      put: async (request: RequestInfo | URL, response: Response) => {
        store.set(keyOf(request), response);
      },
      add: async () => undefined,
      addAll: async () => undefined,
      delete: async (request: RequestInfo | URL) => store.delete(keyOf(request)),
      keys: async () => [...store.keys()],
    } as unknown as Cache;
  }

  async has(name: string): Promise<boolean> {
    return this.stores.has(name);
  }

  entries(name: string): string[] {
    return [...(this.stores.get(name)?.keys() ?? [])];
  }

  async match(request: RequestInfo | URL): Promise<Response | undefined> {
    void request; // this stub never matches anything
    return undefined;
  }

  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name);
  }

  async keys(): Promise<string[]> {
    return [...this.stores.keys()];
  }
}

describe("ensureExerciseMediaCached (Phase 2 media workflow)", () => {
  let db: FormeDatabase;
  let repos: FormeRepositories;
  let exerciseId: string;

  async function seed(): Promise<void> {
    await repos.exercises.importCatalogue([entry()]);
    const stored = await repos.exercises.findBySource("ab-wheel-rollout");
    exerciseId = stored!.id;
  }

  beforeEach(async () => {
    db = createFormeDatabase(`forme-media-${++counter}`);
    repos = createFormeRepositories(db);
    await seed();
  });

  afterEach(() => {
    db.close();
  });

  function okResponse(): Response {
    return new Response("fake-image-bytes", { status: 200 });
  }

  it("fetches each image into the media cache and writes localCacheKey", async () => {
    const storage = new MemoryCacheStorage();
    const fetchImpl = vi.fn(async () => okResponse());

    const result = await ensureExerciseMediaCached(repos, exerciseId, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cacheStorage: storage as unknown as CacheStorage,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.cachedCount).toBe(2);
    expect(result.fetchedCount).toBe(2);
    expect(result.outcomes.every((o) => o.cached && !o.alreadyCached && o.error === null)).toBe(true);

    expect(storage.entries("forme-media-v1").sort()).toEqual([
      "https://cdn.example.com/ab-wheel-peak.webp",
      "https://cdn.example.com/ab-wheel-start.webp",
    ]);

    const media = await repos.exercises.listMedia(exerciseId);
    for (const row of media) {
      expect(row.localCacheKey).toBe(row.remoteUrl);
    }
  });

  it("does NOT refetch when assets are already cached (skip = offline instant)", async () => {
    const storage = new MemoryCacheStorage();
    const fetchImpl = vi.fn(async () => okResponse());
    const options = {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cacheStorage: storage as unknown as CacheStorage,
    };

    await ensureExerciseMediaCached(repos, exerciseId, options);
    const second = await ensureExerciseMediaCached(repos, exerciseId, options);

    expect(fetchImpl).toHaveBeenCalledTimes(2); // still only the first pass
    expect(second.fetchedCount).toBe(0);
    expect(second.cachedCount).toBe(2);
    expect(second.outcomes.every((o) => o.alreadyCached && o.cached)).toBe(true);
  });

  it("records the cache key when the SW route cached the asset before the app did", async () => {
    const storage = new MemoryCacheStorage();
    // Pre-warm like the service worker runtime route would.
    const cache = await storage.open("forme-media-v1");
    await cache.put("https://cdn.example.com/ab-wheel-start.webp", okResponse());
    const fetchImpl = vi.fn(async () => okResponse());

    const result = await ensureExerciseMediaCached(repos, exerciseId, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cacheStorage: storage as unknown as CacheStorage,
    });

    // Only the peak image is fetched; start is adopted from the cache.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const start = result.outcomes.find((o) => o.variant === "start");
    expect(start?.alreadyCached).toBe(true);
    expect(start?.cached).toBe(true);
    const startRow = (await repos.exercises.listMedia(exerciseId)).find((m) => m.variant === "start");
    expect(startRow?.localCacheKey).toBe("https://cdn.example.com/ab-wheel-start.webp");
  });

  it("clears a STALE localCacheKey and retries when the cache entry was evicted", async () => {
    const storage = new MemoryCacheStorage();
    const fetchImpl = vi.fn(async () => okResponse());
    const options = {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cacheStorage: storage as unknown as CacheStorage,
    };

    await ensureExerciseMediaCached(repos, exerciseId, options);
    // Simulate eviction by the expiration plugin.
    await storage.delete("forme-media-v1");

    const result = await ensureExerciseMediaCached(repos, exerciseId, options);
    expect(fetchImpl).toHaveBeenCalledTimes(4); // 2 + 2 refetches
    expect(result.fetchedCount).toBe(2);
    const media = await repos.exercises.listMedia(exerciseId);
    expect(media.every((row) => row.localCacheKey === row.remoteUrl)).toBe(true);
  });

  it("treats fetch failures as non-fatal and keeps the DB truthful", async () => {
    const storage = new MemoryCacheStorage();
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));

    const result = await ensureExerciseMediaCached(repos, exerciseId, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cacheStorage: storage as unknown as CacheStorage,
    });

    expect(result.cachedCount).toBe(0);
    expect(result.outcomes.every((o) => !o.cached && o.error?.startsWith("HTTP 404"))).toBe(true);
    const media = await repos.exercises.listMedia(exerciseId);
    expect(media.every((row) => row.localCacheKey === null)).toBe(true);
  });

  it("skips non-image media rows", async () => {
    const storage = new MemoryCacheStorage();
    const fetchImpl = vi.fn(async () => okResponse());
    await repos.exercises.importCatalogue([
      entry({
        slug: "video-exercise",
        sourceId: "video-exercise",
        media: [
          {
            kind: "video",
            variant: "main",
            remoteUrl: "https://cdn.example.com/video.mp4",
            mimeType: "video/mp4",
            attribution: REPODB_MEDIA_ATTRIBUTION,
          },
        ],
      }),
    ]);
    const stored = await repos.exercises.findBySource("video-exercise");

    const result = await ensureExerciseMediaCached(repos, stored!.id, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cacheStorage: storage as unknown as CacheStorage,
    });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.outcomes).toHaveLength(0);
  });

  it("reports an error for every asset when Cache Storage is unavailable", async () => {
    const result = await ensureExerciseMediaCached(repos, exerciseId, {
      cacheStorage: undefined,
    });

    expect(result.cachedCount).toBe(0);
    expect(
      result.outcomes.every(
        (o: MediaCacheOutcome) => !o.cached && o.error?.includes("Cache Storage is unavailable"),
      ),
    ).toBe(true);
  });
});
