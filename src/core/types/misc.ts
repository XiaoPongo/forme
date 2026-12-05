import type { BaseRecord, ISODateTime, LocalDate } from "./common";

export type GoalType = "weight" | "measurement" | "performance" | "habit" | "other";
export type GoalDirection = "increase" | "decrease" | "reach";
export type GoalStatus = "active" | "achieved" | "abandoned";

export interface GoalRecord extends BaseRecord {
  profileId: string;
  title: string;
  type: GoalType;
  direction: GoalDirection;
  targetValue: number | null;
  /** Display unit of `targetValue` (`kg`, `cm`, `workouts/week`, …). */
  unit: string | null;
  startDate: LocalDate;
  dueDate: LocalDate | null;
  status: GoalStatus;
  note: string | null;
}

export type EquipmentScope = "catalogue" | "user";
export type EquipmentCategory =
  | "free_weights"
  | "machines"
  | "cables"
  | "bodyweight"
  | "accessories"
  | "other";

/**
 * Equipment catalogue + user preferences. Catalogue rows (scope `catalogue`)
 * come from the exercise source; user rows (scope `user`, `profileId` set)
 * describe what the user actually owns. The two scopes are never mixed.
 */
export interface EquipmentRecord extends BaseRecord {
  name: string;
  slug: string;
  category: EquipmentCategory;
  scope: EquipmentScope;
  /** Set for `user` scope; null for `catalogue` scope. */
  profileId: string | null;
}

export type PersonalRecordType =
  | "oneRepMax"
  | "weightForReps"
  | "volume"
  | "time"
  | "distance";

export interface PersonalRecordRecord extends BaseRecord {
  profileId: string;
  exerciseId: string;
  type: PersonalRecordType;
  value: number;
  unit: "kg" | "lb" | "reps" | "seconds" | "meters";
  achievedAt: ISODateTime;
  workoutSessionId: string | null;
  note: string | null;
}

/**
 * Coach insights are deterministic, explainable observations produced by
 * rule modules (future phases) — never opaque AI output. They are stored so
 * they can be dismissed and referenced later.
 */
export interface CoachInsightRecord extends BaseRecord {
  profileId: string;
  /** Rule identifier that produced the insight, e.g. `progression.plateau`. */
  kind: string;
  severity: "info" | "tip" | "warning";
  /** Structured payload the UI renders; no free-form prose. */
  payload: Record<string, unknown>;
  generatedAt: ISODateTime;
  dismissedAt: ISODateTime | null;
}

export type NotificationKind = "reminder" | "achievement" | "system";

export interface NotificationRecord extends BaseRecord {
  profileId: string | null;
  kind: NotificationKind;
  title: string;
  body: string | null;
  scheduledFor: ISODateTime | null;
  readAt: ISODateTime | null;
  payload: Record<string, unknown>;
}
