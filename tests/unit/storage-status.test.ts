// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  detectStorageSupport,
  getStorageStatus,
  isQuotaExceededError,
  requestPersistentStorage,
} from "@/lib/storage/storage-status";

describe("storage protection service", () => {
  it("detects unsupported storage APIs gracefully (jsdom has no navigator.storage)", () => {
    const support = detectStorageSupport();
    expect(support.persistentStorage).toBe(false);
    expect(support.storageEstimate).toBe(false);

    const status = getStorageStatus();
    void status;
  });

  it("getStorageStatus never throws and reports unsupported persistence", async () => {
    const status = await getStorageStatus();
    expect(status.persisted).toBe("unsupported");
    expect(status.estimate).toBeNull();
    expect(status.support.indexedDb).toBe(false); // plain jsdom has no indexedDB (db tests use fake-indexeddb)
  });

  it("requestPersistentStorage returns 'unsupported' when the API is missing", async () => {
    await expect(requestPersistentStorage()).resolves.toBe("unsupported");
  });

  it("recognises quota-exceeded errors across browser spellings", () => {
    const domException = new DOMException("full", "QuotaExceededError");
    expect(isQuotaExceededError(domException)).toBe(true);
    expect(isQuotaExceededError({ name: "QuotaExceededError" })).toBe(true);
    expect(isQuotaExceededError(new DOMException("nope", "TypeError"))).toBe(false);
    expect(isQuotaExceededError(new Error("nope"))).toBe(false);
  });

  it("reports persisted state from the real API when available", async () => {
    // Minimal fake of navigator.storage (persistentStorage path).
    const fakeStorage = {
      persisted: async () => true,
      persist: async () => true,
      estimate: async () => ({ usage: 1024 * 1024, quota: 1024 * 1024 * 1024 }),
    };
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      get: () => fakeStorage,
    });
    try {
      const status = await getStorageStatus();
      expect(status.persisted).toBe("granted");
      expect(status.estimate?.usageBytes).toBe(1024 * 1024);
      expect(status.support.persistentStorage).toBe(true);
      await expect(requestPersistentStorage()).resolves.toBe("granted");

      // Denied is a normal, non-throwing outcome.
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        get: () => ({ ...fakeStorage, persist: async () => false, persisted: async () => false }),
      });
      await expect(requestPersistentStorage()).resolves.toBe("denied");
      const denied = await getStorageStatus();
      expect(denied.persisted).toBe("denied");
    } finally {
      // @ts-expect-error — remove the test fake
      delete navigator.storage;
    }
  });
});
