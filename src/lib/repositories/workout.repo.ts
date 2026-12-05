import { createBaseRecord, nowIso } from "@/core/domain/record";
import type { WorkoutSetRecord } from "@/core/types/workout";
import { workoutSetInputSchema, type WorkoutSetInput } from "@/core/validation/workout";
import type { ISODateTime } from "@/core/types/common";
import type {
  WorkoutExerciseRecord,
  WorkoutSessionRecord,
} from "@/core/types/workout";
import {
  workoutSessionInputSchema,
  type WorkoutSessionInput,
} from "@/core/validation/workout";
import type { FormeDatabase } from "@/lib/db/dexie";
import { DataError, notFound, toDataError } from "@/lib/db/errors";
import { sessionTransaction } from "@/lib/db/transactions";
import { z } from "zod";

export interface SessionWithExercises {
  session: WorkoutSessionRecord;
  exercises: WorkoutExerciseRecord[];
}

export interface SessionListOptions {
  status?: WorkoutSessionRecord["status"];
  limit?: number;
}

/**
 * WorkoutRepository — data access for sessions and their exercises.
 * Phase 1 ships creation/read/completion so onboarding→data-layer flow is
 * testable end-to-end; set logging and plan CRUD arrive with the engine
 * (Phase 2) using the same patterns.
 */
export class WorkoutRepository {
  constructor(private readonly db: FormeDatabase) {}

  /**
   * Create a session with its exercise list in ONE transaction — a session can
   * never exist without its exercises or vice versa.
   */
  async createSession(
    input: WorkoutSessionInput,
    options?: { startedAt?: ISODateTime },
  ): Promise<SessionWithExercises> {
    const parsed = workoutSessionInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Workout session input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const data = parsed.data;
    const now = options?.startedAt ?? nowIso();

    const session: WorkoutSessionRecord = {
      ...createBaseRecord(now),
      profileId: data.profileId,
      planId: data.planId ?? null,
      dayId: data.dayId ?? null,
      name: data.name,
      status: "active",
      startedAt: now,
      endedAt: null,
      localDate: data.localDate,
      utcOffsetMinutes: data.utcOffsetMinutes,
      notes: data.notes ?? null,
    };

    const exercises: WorkoutExerciseRecord[] = data.exercises.map((e, index) => ({
      ...createBaseRecord(now),
      sessionId: session.id,
      exerciseId: e.exerciseId,
      orderIndex: e.orderIndex ?? index,
      targetSets: e.targetSets ?? null,
      targetReps: e.targetReps ?? null,
      targetRestSeconds: e.targetRestSeconds ?? null,
      notes: e.notes ?? null,
    }));

    try {
      await sessionTransaction(this.db, async () => {
        await this.db.workoutSessions.add(session);
        await this.db.workoutExercises.bulkAdd(exercises);
      });
      return { session, exercises };
    } catch (error) {
      throw toDataError(error);
    }
  }

  async getSession(id: string): Promise<SessionWithExercises | null> {
    try {
      const session = await this.db.workoutSessions.get(id);
      if (!session) return null;
      const exercises = await this.db.workoutExercises
        .where("sessionId")
        .equals(id)
        .sortBy("orderIndex");
      return { session, exercises };
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Session + exercises, throws NOT_FOUND when absent. */
  async getExistingSession(id: string): Promise<SessionWithExercises> {
    const result = await this.getSession(id);
    if (!result) throw notFound(`Workout session ${id} not found`);
    return result;
  }

  async listSessions(
    profileId: string,
    options: SessionListOptions = {},
  ): Promise<WorkoutSessionRecord[]> {
    try {
      let rows = await this.db.workoutSessions
        .where("profileId")
        .equals(profileId)
        .toArray();
      if (options.status) {
        rows = rows.filter((r) => r.status === options.status);
      }
      rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      return options.limit ? rows.slice(0, options.limit) : rows;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Mark a session completed and stamp its end time. */
  async completeSession(id: string, endedAt: ISODateTime = nowIso()): Promise<WorkoutSessionRecord> {
    return this.transitionSession(id, "completed", endedAt);
  }

  /** Explicit user-written session note (optional, shown in history/detail). */
  async updateSessionNotes(id: string, notes: string | null): Promise<WorkoutSessionRecord> {
    try {
      const existing = await this.db.workoutSessions.get(id);
      if (!existing) throw notFound(`Workout session ${id} not found`);
      const updated: WorkoutSessionRecord = {
        ...existing,
        notes: notes && notes.trim().length > 0 ? notes.trim() : null,
        updatedAt: nowIso(),
      };
      await this.db.workoutSessions.put(updated);
      return updated;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Mark a session abandoned (kept for history — no silent deletion). */
  async abandonSession(id: string, endedAt: ISODateTime = nowIso()): Promise<WorkoutSessionRecord> {
    return this.transitionSession(id, "abandoned", endedAt);
  }

  private async transitionSession(
    id: string,
    status: WorkoutSessionRecord["status"],
    endedAt: ISODateTime,
  ): Promise<WorkoutSessionRecord> {
    try {
      const existing = await this.db.workoutSessions.get(id);
      if (!existing) throw notFound(`Workout session ${id} not found`);
      const updated: WorkoutSessionRecord = {
        ...existing,
        status,
        endedAt,
        updatedAt: nowIso(),
      };
      await this.db.workoutSessions.put(updated);
      return updated;
    } catch (error) {
      throw toDataError(error);
    }
  }

  // ------------------------------------------------------------------
  // Phase 2C/3 extensions: set logging, session graph, resume support
  // ------------------------------------------------------------------

  /**
   * Recent completed sessions WITH their full set graph — the data source for
   * the history analyser, progression engine and progress views. Ordered
   * newest-first, bounded by `limit` sessions.
   */
  async listCompletedSessionGraphs(
    profileId: string,
    limit = 30,
  ): Promise<Array<{
    session: WorkoutSessionRecord;
    exercises: WorkoutExerciseRecord[];
    setsByExercise: Map<string, WorkoutSetRecord[]>;
  }>> {
    try {
      const sessions = await this.listSessions(profileId, { status: "completed", limit });
      const graphs = [];
      for (const session of sessions) {
        const graph = await this.getFullSession(session.id);
        if (graph) graphs.push(graph);
      }
      return graphs;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** The user's in-progress session, if any (resume path). */
  async getActiveSession(profileId: string): Promise<WorkoutSessionRecord | null> {
    try {
      const rows = await this.listSessions(profileId, { status: "active", limit: 1 });
      return rows[0] ?? null;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Log ONE set inside the session transaction family. Only completed sets
   * are stored — a skipped set is simply absent (planned vs done is derived).
   */
  async addSet(input: WorkoutSetInput): Promise<WorkoutSetRecord> {
    const parsed = workoutSetInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new DataError({
        code: "VALIDATION_FAILED",
        message: "Workout set input is invalid",
        details: z.prettifyError(parsed.error),
      });
    }
    const data = parsed.data;
    try {
      const sessionExercise = await this.db.workoutExercises.get(data.sessionExerciseId);
      if (!sessionExercise) throw notFound(`Session exercise ${data.sessionExerciseId} not found`);
      const session = await this.db.workoutSessions.get(sessionExercise.sessionId);
      if (!session) throw notFound(`Workout session ${sessionExercise.sessionId} not found`);
      if (session.status !== "active") {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: "Sets can only be logged on an active session",
        });
      }
      const record: WorkoutSetRecord = {
        ...createBaseRecord(nowIso()),
        sessionExerciseId: data.sessionExerciseId,
        setIndex: data.setIndex,
        weightKg: data.weightKg ?? null,
        reps: data.reps ?? null,
        rpe: data.rpe ?? null,
        rir: data.rir ?? null,
        durationSeconds: data.durationSeconds ?? null,
        distanceMeters: data.distanceMeters ?? null,
        isWarmup: data.isWarmup ?? false,
        notes: data.notes ?? null,
        completedAt: nowIso(),
      };
      await this.db.workoutSets.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Replace a logged set (explicit edit workflow — never silent). */
  async updateSet(setId: string, patch: Partial<Pick<WorkoutSetInput, "weightKg" | "reps" | "rpe" | "rir" | "durationSeconds" | "distanceMeters" | "notes">>): Promise<WorkoutSetRecord> {
    try {
      const row = await this.db.workoutSets.get(setId);
      if (!row) throw notFound(`Workout set ${setId} not found`);
      const updated: WorkoutSetRecord = {
        ...row,
        weightKg: patch.weightKg !== undefined ? (patch.weightKg ?? null) : row.weightKg,
        reps: patch.reps !== undefined ? (patch.reps ?? null) : row.reps,
        rpe: patch.rpe !== undefined ? (patch.rpe ?? null) : row.rpe,
        rir: patch.rir !== undefined ? (patch.rir ?? null) : row.rir,
        durationSeconds: patch.durationSeconds !== undefined ? (patch.durationSeconds ?? null) : row.durationSeconds,
        distanceMeters: patch.distanceMeters !== undefined ? (patch.distanceMeters ?? null) : row.distanceMeters,
        notes: patch.notes !== undefined ? (patch.notes ?? null) : row.notes,
        updatedAt: nowIso(),
      };
      await this.db.workoutSets.put(updated);
      return updated;
    } catch (error) {
      throw toDataError(error);
    }
  }

  async deleteSet(setId: string): Promise<void> {
    try {
      await this.db.workoutSets.delete(setId);
    } catch (error) {
      throw toDataError(error);
    }
  }

  async listSetsForSession(sessionId: string): Promise<WorkoutSetRecord[]> {
    try {
      const exercises = await this.db.workoutExercises
        .where("sessionId")
        .equals(sessionId)
        .toArray();
      const byId = new Map(exercises.map((e) => [e.id, e]));
      const sets: WorkoutSetRecord[] = [];
      for (const ex of exercises) {
        const rows = await this.db.workoutSets
          .where("sessionExerciseId")
          .equals(ex.id)
          .toArray();
        for (const row of rows) sets.push(row);
      }
      sets.sort((a, b) => {
        const ea = byId.get(a.sessionExerciseId);
        const eb = byId.get(b.sessionExerciseId);
        const oa = (ea?.orderIndex ?? 0) * 100 + a.setIndex;
        const ob = (eb?.orderIndex ?? 0) * 100 + b.setIndex;
        return oa - ob;
      });
      return sets;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Sets for one exercise of a session, ordered by set index. */
  async listSetsForExercise(sessionExerciseId: string): Promise<WorkoutSetRecord[]> {
    try {
      const rows = await this.db.workoutSets
        .where("sessionExerciseId")
        .equals(sessionExerciseId)
        .toArray();
      rows.sort((a, b) => a.setIndex - b.setIndex);
      return rows;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Add an exercise to an ACTIVE session (execution-time add). Appended at
   * the end; targets come from the UI (copy of the prescription or manual).
   */
  async addExerciseToSession(
    sessionId: string,
    exercise: { exerciseId: string; targetSets: number | null; targetReps: string | null; targetRestSeconds: number | null; notes?: string | null },
  ): Promise<WorkoutExerciseRecord> {
    try {
      const session = await this.db.workoutSessions.get(sessionId);
      if (!session) throw notFound(`Workout session ${sessionId} not found`);
      if (session.status !== "active") {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: "Exercises can only be added to an active session",
        });
      }
      const existing = await this.db.workoutExercises
        .where("sessionId")
        .equals(sessionId)
        .toArray();
      const record: WorkoutExerciseRecord = {
        ...createBaseRecord(nowIso()),
        sessionId,
        exerciseId: exercise.exerciseId,
        orderIndex: existing.length,
        targetSets: exercise.targetSets,
        targetReps: exercise.targetReps,
        targetRestSeconds: exercise.targetRestSeconds,
        notes: exercise.notes ?? null,
      };
      await this.db.workoutExercises.add(record);
      return record;
    } catch (error) {
      throw toDataError(error);
    }
  }

  /** Remove an exercise (and its sets) from an ACTIVE session — explicit action. */
  async removeExerciseFromSession(sessionId: string, sessionExerciseId: string): Promise<void> {
    try {
      const session = await this.db.workoutSessions.get(sessionId);
      if (!session) throw notFound(`Workout session ${sessionId} not found`);
      if (session.status !== "active") {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: "Exercises can only be removed from an active session",
        });
      }
      const target = await this.db.workoutExercises.get(sessionExerciseId);
      if (!target || target.sessionId !== sessionId) {
        throw notFound(`Session exercise ${sessionExerciseId} not found`);
      }
      await this.db.transaction("rw", [this.db.workoutExercises, this.db.workoutSets], async () => {
        const sets = await this.db.workoutSets
          .where("sessionExerciseId")
          .equals(sessionExerciseId)
          .toArray();
        await this.db.workoutSets.bulkDelete(sets.map((s) => s.id));
        await this.db.workoutExercises.delete(sessionExerciseId);
      });
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Full session graph: session + ordered exercises + sets per exercise.
   * The workhorse for execution, summary, history detail and progress views.
   */
  async getFullSession(sessionId: string): Promise<{
    session: WorkoutSessionRecord;
    exercises: WorkoutExerciseRecord[];
    setsByExercise: Map<string, WorkoutSetRecord[]>;
  } | null> {
    try {
      const base = await this.getSession(sessionId);
      if (!base) return null;
      const sets = await this.listSetsForSession(sessionId);
      const setsByExercise = new Map<string, WorkoutSetRecord[]>();
      for (const set of sets) {
        const list = setsByExercise.get(set.sessionExerciseId) ?? [];
        list.push(set);
        setsByExercise.set(set.sessionExerciseId, list);
      }
      return { session: base.session, exercises: base.exercises, setsByExercise };
    } catch (error) {
      throw toDataError(error);
    }
  }

  /**
   * Replace the whole exercise list of an ACTIVE session (preview edits).
   * Exercises with logged sets are protected — the replacement aborts rather
   * than losing log data (explicit edit workflows handle those first).
   */
  async replaceSessionExercises(
    sessionId: string,
    exercises: Array<Pick<WorkoutExerciseRecord, "exerciseId" | "targetSets" | "targetReps" | "targetRestSeconds" | "notes">>,
  ): Promise<WorkoutExerciseRecord[]> {
    try {
      const session = await this.db.workoutSessions.get(sessionId);
      if (!session) throw notFound(`Workout session ${sessionId} not found`);
      if (session.status !== "active") {
        throw new DataError({
          code: "VALIDATION_FAILED",
          message: "Only an active session's exercise list can be replaced",
        });
      }
      const now = nowIso();
      return await this.db.transaction(
        "rw",
        [this.db.workoutExercises, this.db.workoutSets],
        async () => {
          const existing = await this.db.workoutExercises
            .where("sessionId")
            .equals(sessionId)
            .toArray();
          for (const e of existing) {
            const sets = await this.db.workoutSets
              .where("sessionExerciseId")
              .equals(e.id)
              .toArray();
            if (sets.length > 0) {
              throw new DataError({
                code: "VALIDATION_FAILED",
                message: "This session already has logged sets — finish it or edit sets instead of replacing the list",
              });
            }
          }
          await this.db.workoutSets
            .where("sessionExerciseId")
            .anyOf(existing.map((e) => e.id))
            .delete();
          await this.db.workoutExercises
            .where("sessionId")
            .equals(sessionId)
            .delete();
          const rows: WorkoutExerciseRecord[] = exercises.map((e, index) => ({
            ...createBaseRecord(now),
            sessionId,
            exerciseId: e.exerciseId,
            orderIndex: index,
            targetSets: e.targetSets,
            targetReps: e.targetReps,
            targetRestSeconds: e.targetRestSeconds,
            notes: e.notes ?? null,
          }));
          await this.db.workoutExercises.bulkAdd(rows);
          return rows;
        },
      );
    } catch (error) {
      throw toDataError(error);
    }
  }
}
