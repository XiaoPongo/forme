import { createBaseRecord, nowIso, touchRecord } from "@/core/domain/record";
import type { TrainingProfileRecord } from "@/core/types/training";
import { trainingProfileInputSchema, type TrainingProfileInput } from "@/core/validation/training";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, toDataError } from "@/lib/db/errors";
import { z } from "zod";

/**
 * TrainingProfileRepository — the personalisation record that drives programme
 * generation. One row per profile (`&profileId`). Upsert semantics: writing a
 * profile that exists updates it in place; history is never touched (session
 * rows carry their own copies of what they need).
 */
export class TrainingProfileRepository {
  constructor(private readonly db: FormeDatabase) {}

  async get(profileId: string): Promise<TrainingProfileRecord | null> {
    try {
      const row = await this.db.trainingProfiles.get(profileId);
      return row ?? null;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Validate + upsert the training profile for a user. */
  async upsert(profileId: string, input: TrainingProfileInput): Promise<TrainingProfileRecord> {
    const parsed = trainingProfileInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Training profile input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    try {
      const existing = await this.db.trainingProfiles.get(profileId);
      const record: TrainingProfileRecord = existing
        ? { ...existing, ...parsed.data, limitationNote: parsed.data.limitationNote ?? null, updatedAt: nowIso() }
        : { ...createBaseRecord(nowIso()), profileId, ...parsed.data, limitationNote: parsed.data.limitationNote ?? null };
      await this.db.trainingProfiles.put(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Mark a record updated (partial changes go through upsert with merged data). */
  async touch(record: TrainingProfileRecord): Promise<TrainingProfileRecord> {
    const updated = touchRecord(record);
    try {
      await this.db.trainingProfiles.put(updated);
      return updated;
    } catch (error) {
      throw toDataError(error);
    }
  }
}
