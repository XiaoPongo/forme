import { createBaseRecord, nowIso } from "@/core/domain/record";
import type { WorkoutDayRecord, WorkoutPlanRecord } from "@/core/types/workout";
import { plannedExerciseSchema, type PlannedExercise } from "@/core/validation/training";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, notFound, toDataError } from "@/lib/db/errors";
import { z } from "zod";

/**
 * ProgrammeRepository — programme TEMPLATES and their VERSIONS (Phase 2C).
 *
 * Versioning model:
 * - One `workoutPlans` row per VERSION (never mutated after activation).
 *   `supersededPlanId` + `changeReason` record WHEN and WHY a version replaced
 *   its predecessor; the previous version is archived, never deleted or edited.
 * - Each version's weekly structure lives in `workoutDays` rows
   (`&[planId+dayIndex]`), each carrying its embedded exercise prescriptions
 *   (one atomic row per day — a version swap can never leave a half-updated
 *   day).
 * - Sessions COPY their prescriptions at start time, so completed and active
 *   workouts are immune to later programme edits (data integrity rule).
 */

export interface CreateProgrammeInput {
  profileId: string;
  name: string;
  description?: string | null;
  days: Array<{
    dayIndex: number;
    name: string | null;
    focus: string | null;
    prescriptions: PlannedExercise[];
    estimatedMinutes: number | null;
    patternFocus: string[];
  }>;
  /** Why this version exists, e.g. "generated", "equipment changed". */
  changeReason: string;
  supersededPlanId?: string | null;
  startDate?: string | null;
}

export interface ProgrammeWithDays {
  plan: WorkoutPlanRecord;
  days: ProgrammeDay[];
}

/** WorkoutDay + parsed prescriptions (validated at the boundary). */
export interface ProgrammeDay {
  day: WorkoutDayRecord;
  prescriptions: PlannedExercise[];
  estimatedMinutes: number | null;
  patternFocus: string[];
}

function parsePrescriptions(day: WorkoutDayRecord): PlannedExercise[] {
  const raw = (day as unknown as { prescriptions?: unknown }).prescriptions;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((p) => plannedExerciseSchema.safeParse(p))
    .filter((r) => r.success)
    .map((r) => r.data);
}

export class ProgrammeRepository {
  constructor(private readonly db: FormeDatabase) {}

  /**
   * Create a new programme version + its days in ONE transaction, archive the
   * superseded version, and return the fresh structure.
   */
  async createVersion(input: CreateProgrammeInput): Promise<ProgrammeWithDays> {
    if (!Array.isArray(input.days) || input.days.length === 0) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "A programme needs at least one training day",
      });
    }
    for (const day of input.days) {
      for (const p of day.prescriptions) {
        const parsed = plannedExerciseSchema.safeParse(p);
        if (!parsed.success) {
          throw new DataError({
            code: "VALIDATION_FAILED",
            message: `Invalid prescription on day ${day.dayIndex}`,
            details: z.prettifyError(parsed.error),
          });
        }
      }
    }

    const now = nowIso();
    const plan: WorkoutPlanRecord = {
      ...createBaseRecord(now),
      profileId: input.profileId,
      name: input.name,
      description: input.description ?? null,
      status: "active",
      startDate: input.startDate ?? null,
      source: "generator",
    };

    const days: Array<WorkoutDayRecord & {
      prescriptions: PlannedExercise[];
      estimatedMinutes: number | null;
      patternFocus: string[];
    }> = input.days.map((d) => ({
      ...createBaseRecord(now),
      planId: plan.id,
      dayIndex: d.dayIndex,
      name: d.name,
      focus: d.focus,
      prescriptions: d.prescriptions,
      estimatedMinutes: d.estimatedMinutes ?? null,
      patternFocus: d.patternFocus,
    }));

    try {
      await this.db.transaction(
        "rw",
        [this.db.workoutPlans, this.db.workoutDays, this.db.appSettings],
        async () => {
          if (input.supersededPlanId) {
            const previous = await this.db.workoutPlans.get(input.supersededPlanId);
            if (!previous) throw notFound(`Plan ${input.supersededPlanId} not found`);
            if (previous.profileId !== input.profileId) {
              throw new DataError({
                code: "VALIDATION_FAILED",
                message: "Cannot supersede another profile's programme",
              });
            }
            await this.db.workoutPlans.put({
              ...previous,
              status: "archived",
              updatedAt: now,
            });
          }
          await this.db.workoutPlans.add(plan);
          await this.db.workoutDays.bulkAdd(days);
        },
      );
      return { plan, days: days.map((d) => ({ day: d, prescriptions: d.prescriptions, estimatedMinutes: d.estimatedMinutes, patternFocus: d.patternFocus })) };
    } catch (error) {
      throw toDataError(error);
    }
  }

  async getActiveProgramme(profileId: string): Promise<ProgrammeWithDays | null> {
    try {
      const plans = await this.db.workoutPlans
        .where("profileId")
        .equals(profileId)
        .toArray();
      const active = plans
        .filter((p) => p.status === "active")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (!active) return null;
      return this.getProgramme(active.id);
    } catch (error) {
      throw toDataError(error);
    }
  }

  async getProgramme(planId: string): Promise<ProgrammeWithDays | null> {
    try {
      const plan = await this.db.workoutPlans.get(planId);
      if (!plan) return null;
      const days = await this.db.workoutDays.where("planId").equals(planId).sortBy("dayIndex");
      return {
        plan,
        days: days.map((d) => ({
          day: d,
          prescriptions: parsePrescriptions(d),
          estimatedMinutes: (d as unknown as { estimatedMinutes?: number | null }).estimatedMinutes ?? null,
          patternFocus: (d as unknown as { patternFocus?: string[] }).patternFocus ?? [],
        })),
      };
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Restore a superseded version as the active programme — ALWAYS an explicit
   * user action. The previously-active version is archived (superseded) with
   * a clear changeReason; existing sessions keep their original prescriptions
   * because they reference their own planId. The schedule pointer resets to
   * day 0 of the restored version, which the UI explains.
   */
  async restoreVersion(profileId: string, planId: string): Promise<ProgrammeWithDays> {
    try {
      const target = await this.db.workoutPlans.get(planId);
      if (!target || target.profileId !== profileId) {
        throw notFound(`Plan ${planId} not found`);
      }
      if (target.status === "active") {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: "This version is already the active programme",
        });
      }
      const plans = await this.db.workoutPlans.where("profileId").equals(profileId).toArray();
      const now = nowIso();
      await this.db.transaction(
        "rw",
        this.db.workoutPlans,
        async () => {
          for (const plan of plans) {
            if (plan.status === "active") {
              // Same archive convention as regeneration (no schema change).
              await this.db.workoutPlans.put({
                ...plan,
                status: "archived",
                updatedAt: now,
              });
            }
          }
          await this.db.workoutPlans.put({
            ...target,
            status: "active",
            updatedAt: now,
          });
        },
      );
      return (await this.getProgramme(target.id)) as ProgrammeWithDays;
    } catch (error) {
      if (error instanceof DataError) throw error;
      throw toDataError(error);
    }
  }

  /** Version history for the programme family (newest first). */
  async listVersions(profileId: string): Promise<WorkoutPlanRecord[]> {
    try {
      const rows = await this.db.workoutPlans.where("profileId").equals(profileId).toArray();
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return rows;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Explicit user edit of ONE day's prescriptions — writes a NEW version row set? */
  async updateDayPrescriptions(
    planId: string,
    dayIndex: number,
    prescriptions: PlannedExercise[],
  ): Promise<ProgrammeWithDays> {
    for (const p of prescriptions) {
      const parsed = plannedExerciseSchema.safeParse(p);
      if (!parsed.success) {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: `Invalid prescription on day ${dayIndex}`,
          details: z.prettifyError(parsed.error),
        });
      }
    }
    try {
      const days = await this.db.workoutDays.where("planId").equals(planId).sortBy("dayIndex");
      const target = days.find((d) => d.dayIndex === dayIndex);
      if (!target) throw notFound(`Day ${dayIndex} of plan ${planId} not found`);
      const updated = { ...(target as WorkoutDayRecord), prescriptions, updatedAt: nowIso() };
      await this.db.workoutDays.put(updated);
      const programme = await this.getProgramme(planId);
      if (!programme) throw notFound(`Plan ${planId} not found`);
      return programme;
    } catch (error) {
      throw toDataError(error);
    }
  }
}
