import { createBaseRecord, touchRecord } from "@/core/domain/record";
import type {
  BodyFatEntryRecord,
  BodyMeasurementRecord,
  WeightEntryRecord,
} from "@/core/types/measurement";
import {
  bodyFatInputSchema,
  bodyMeasurementInputSchema,
  weightEntryInputSchema,
  type BodyFatInput,
  type BodyMeasurementInput,
  type WeightEntryInputModel,
} from "@/core/validation/measurement";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, toDataError } from "@/lib/db/errors";
import { z } from "zod";

/**
 * MeasurementRepository — weight, circumference and body-fat records.
 *
 * Weight entries are unique per (profileId, localDate): re-logging the same day
 * UPDATES the existing entry (upsert semantics). Nothing is ever deleted here;
 * correction is an update with full provenance (`updatedAt`).
 */
export class MeasurementRepository {
  constructor(private readonly db: FormeDatabase) {}

  async addWeightEntry(input: WeightEntryInputModel): Promise<WeightEntryRecord> {
    const parsed = weightEntryInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Weight entry is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const data = parsed.data;
    try {
      const existing = await this.db.weightEntries
        .where("[profileId+localDate]")
        .equals([data.profileId, data.localDate])
        .first();

      if (existing) {
        const updated = touchRecord({
          ...existing,
          weightKg: data.weightKg,
          source: data.source,
          note: data.note ?? null,
        });
        await this.db.weightEntries.put(updated);
        return updated;
      }

      const record: WeightEntryRecord = {
        ...createBaseRecord(),
        profileId: data.profileId,
        localDate: data.localDate,
        utcOffsetMinutes: data.utcOffsetMinutes,
        weightKg: data.weightKg,
        source: data.source,
        note: data.note ?? null,
      };
      await this.db.weightEntries.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async getWeightEntry(profileId: string, localDate: string): Promise<WeightEntryRecord | null> {
    try {
      const record = await this.db.weightEntries
        .where("[profileId+localDate]")
        .equals([profileId, localDate])
        .first();
      return record ?? null;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Newest first. */
  async listWeightEntries(
    profileId: string,
    options: { limit?: number } = {},
  ): Promise<WeightEntryRecord[]> {
    try {
      const rows = await this.db.weightEntries
        .where("profileId")
        .equals(profileId)
        .toArray();
      rows.sort((a, b) => b.localDate.localeCompare(a.localDate));
      return options.limit ? rows.slice(0, options.limit) : rows;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async addBodyMeasurement(input: BodyMeasurementInput): Promise<BodyMeasurementRecord> {
    const parsed = bodyMeasurementInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Body measurement is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const data = parsed.data;
    const record: BodyMeasurementRecord = {
      ...createBaseRecord(),
      profileId: data.profileId,
      localDate: data.localDate,
      utcOffsetMinutes: data.utcOffsetMinutes,
      site: data.site,
      valueCm: data.valueCm,
      note: data.note ?? null,
    };
    try {
      await this.db.bodyMeasurements.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async addBodyFatEntry(input: BodyFatInput): Promise<BodyFatEntryRecord> {
    const parsed = bodyFatInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Body-fat entry is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const data = parsed.data;
    const record: BodyFatEntryRecord = {
      ...createBaseRecord(),
      profileId: data.profileId,
      localDate: data.localDate,
      utcOffsetMinutes: data.utcOffsetMinutes,
      method: data.method,
      bodyFatPercent: data.bodyFatPercent,
      note: data.note ?? null,
    };
    try {
      await this.db.bodyFatEntries.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listBodyMeasurements(profileId: string, site?: string): Promise<BodyMeasurementRecord[]> {
    try {
      const rows = await this.db.bodyMeasurements
        .where("profileId")
        .equals(profileId)
        .toArray();
      const filtered = site ? rows.filter((r) => r.site === site) : rows;
      return filtered.sort((a, b) => b.localDate.localeCompare(a.localDate));
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listBodyFatEntries(profileId: string): Promise<BodyFatEntryRecord[]> {
    try {
      const rows = await this.db.bodyFatEntries
        .where("profileId")
        .equals(profileId)
        .toArray();
      return rows.sort((a, b) => b.localDate.localeCompare(a.localDate));
    } catch (error) {
      throw toDataError(error);
    }
  }
}
