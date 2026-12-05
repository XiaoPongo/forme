import type { BaseRecord, ISODateTime } from "@/core/types/common";

/** Singleton id generator — swappable in tests. Uses crypto.randomUUID when available. */
export function generateId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  // Deterministic fallback (test environments without WebCrypto).
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function nowIso(): ISODateTime {
  return new Date().toISOString();
}

export function createBaseRecord(
  now: ISODateTime = nowIso(),
  id: string = generateId(),
): Pick<BaseRecord, "id" | "createdAt" | "updatedAt"> {
  return { id, createdAt: now, updatedAt: now };
}

/** Returns a copy of the record with `updatedAt` bumped — never mutates the input. */
export function touchRecord<T extends BaseRecord>(record: T, now: ISODateTime = nowIso()): T {
  return { ...record, updatedAt: now };
}
