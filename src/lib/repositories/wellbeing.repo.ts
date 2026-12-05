import { createBaseRecord, nowIso } from "@/core/domain/record";
import { sleepMinutes } from "@/core/domain/day";
import type { ProgressPhotoRecord } from "@/core/types/measurement";
import type {
  HydrationEntryRecord,
  RecoveryEntryRecord,
  SleepEntryRecord,
} from "@/core/types/wellbeing";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, notFound, toDataError } from "@/lib/db/errors";
import {
  hydrationEntryInputSchema,
  progressPhotoMetaSchema,
  recoveryEntryInputSchema,
  sleepEntryInputSchema,
  type HydrationEntryInput,
  type ProgressPhotoMetaInput,
  type RecoveryEntryInput,
  type SleepEntryInput,
} from "@/core/validation/wellbeing";
import { z } from "zod";

/**
 * WellbeingRepository — recovery check-ins, sleep, hydration and progress
 * photos (Phase 3). All local-only; photos are Blobs inside IndexedDB and are
 * EXCLUDED from exports unless the user explicitly opts in. Nothing here is
 * interpreted medically — ratings are stored verbatim and shown back.
 */
export class WellbeingRepository {
  constructor(private readonly db: FormeDatabase) {}

  // --- Recovery check-in (one per local day; upsert) ---

  async upsertRecoveryEntry(input: RecoveryEntryInput): Promise<RecoveryEntryRecord> {
    const parsed = recoveryEntryInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Recovery entry input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    try {
      const existing = await this.db.recoveryEntries
        .where("[profileId+localDate]")
        .equals([parsed.data.profileId, parsed.data.localDate])
        .first();
      const data = { ...parsed.data, note: parsed.data.note ?? null };
      const record: RecoveryEntryRecord = existing
        ? { ...existing, ...data, updatedAt: nowIso() }
        : { ...createBaseRecord(nowIso()), ...data };
      await this.db.recoveryEntries.put(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async getRecoveryEntry(profileId: string, localDate: string): Promise<RecoveryEntryRecord | null> {
    try {
      const row = await this.db.recoveryEntries
        .where("[profileId+localDate]")
        .equals([profileId, localDate])
        .first();
      return row ?? null;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listRecoveryEntries(profileId: string, limit = 30): Promise<RecoveryEntryRecord[]> {
    try {
      const rows = await this.db.recoveryEntries
        .where("profileId")
        .equals(profileId)
        .toArray();
      rows.sort((a, b) => b.localDate.localeCompare(a.localDate));
      return rows.slice(0, limit);
    } catch (error) {
      throw toDataError(error);
    }
  }

  // --- Sleep (night-of local date) ---

  async addSleepEntry(input: SleepEntryInput): Promise<SleepEntryRecord> {
    const parsed = sleepEntryInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Sleep entry input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const data = parsed.data;
    // localDate = the MORNING the user wakes up (log date), supplied by the UI
    // with the user's offset; duration is computed at write time (denormalised).
    const record: SleepEntryRecord = {
      ...createBaseRecord(nowIso()),
      profileId: data.profileId,
      startedAt: data.startedAt,
      endedAt: data.endedAt,
      durationMinutes: sleepMinutes(data.startedAt, data.endedAt),
      quality: data.quality ?? null,
      note: data.note ?? null,
      localDate: data.localDate,
      utcOffsetMinutes: data.utcOffsetMinutes,
    };
    try {
      await this.db.sleepEntries.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listSleepEntries(profileId: string, limit = 30): Promise<SleepEntryRecord[]> {
    try {
      const rows = await this.db.sleepEntries.where("profileId").equals(profileId).toArray();
      rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      return rows.slice(0, limit);
    } catch (error) {
      throw toDataError(error);
    }
  }

  async getLatestSleepEntry(profileId: string): Promise<SleepEntryRecord | null> {
    const rows = await this.listSleepEntries(profileId, 1);
    return rows[0] ?? null;
  }

  // --- Hydration (many events per day; totals aggregated in queries) ---

  async addHydrationEntry(input: HydrationEntryInput): Promise<HydrationEntryRecord> {
    const parsed = hydrationEntryInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Hydration entry input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const record: HydrationEntryRecord = {
      ...createBaseRecord(nowIso()),
      ...parsed.data,
      beverageType: parsed.data.beverageType ?? null,
      loggedAt: nowIso(),
    };
    try {
      await this.db.hydrationEntries.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listHydrationForDay(profileId: string, localDate: string): Promise<HydrationEntryRecord[]> {
    try {
      const rows = await this.db.hydrationEntries
        .where("[profileId+localDate]")
        .equals([profileId, localDate])
        .toArray();
      rows.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
      return rows;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async totalHydrationForDay(profileId: string, localDate: string): Promise<number> {
    const rows = await this.listHydrationForDay(profileId, localDate);
    return rows.reduce((sum, row) => sum + row.amountMl, 0);
  }

  // --- Progress photos (Blobs in IDB; never leave the device) ---

  async addProgressPhoto(meta: ProgressPhotoMetaInput, blob: Blob): Promise<ProgressPhotoRecord> {
    const parsed = progressPhotoMetaSchema.safeParse(meta);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Progress photo metadata is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    if (!(blob instanceof Blob) || blob.size === 0) {
      throw new DataError({ code: "VALIDATION_FAILED", message: "Photo data is missing" });
    }
    if (blob.size > 15 * 1024 * 1024) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Photo is larger than 15 MB — choose a smaller image",
      });
    }
    const record: ProgressPhotoRecord = {
      ...createBaseRecord(nowIso()),
      ...parsed.data,
      note: parsed.data.note ?? null,
      blob,
    };
    try {
      await this.db.progressPhotos.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listProgressPhotos(profileId: string, limit = 100): Promise<ProgressPhotoRecord[]> {
    try {
      const rows = await this.db.progressPhotos.where("profileId").equals(profileId).toArray();
      rows.sort((a, b) => b.localDate.localeCompare(a.localDate));
      return rows.slice(0, limit);
    } catch (error) {
      throw toDataError(error);
    }
  }

  async deleteProgressPhoto(profileId: string, photoId: string): Promise<void> {
    try {
      const row = await this.db.progressPhotos.get(photoId);
      if (!row || row.profileId !== profileId) {
        throw notFound(`Progress photo ${photoId} not found`);
      }
      await this.db.progressPhotos.delete(photoId);
    } catch (error) {
      throw toDataError(error);
    }
  }
}
