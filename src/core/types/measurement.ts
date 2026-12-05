import type { BaseRecord, LocalDayContext } from "./common";

/** Body weight logged once per local day. Re-logging the same day updates the entry. */
export interface WeightEntryRecord extends BaseRecord, LocalDayContext {
  profileId: string;
  /** Kilograms — the canonical unit; display converts per profile.unitSystem. */
  weightKg: number;
  source: "manual" | "import";
  note: string | null;
}

/** Circumference measurements (chest, waist, arms, …). */
export interface BodyMeasurementRecord extends BaseRecord, LocalDayContext {
  profileId: string;
  /** Measurement site slug, e.g. `chest`, `waist`, `upper_arm_left`. */
  site: string;
  /** Centimetres — canonical unit. */
  valueCm: number;
  note: string | null;
}

export type BodyFatMethod = "caliper" | "bia" | "dexa" | "other";

export interface BodyFatEntryRecord extends BaseRecord, LocalDayContext {
  profileId: string;
  method: BodyFatMethod;
  bodyFatPercent: number;
  note: string | null;
}

/** Progress photos are stored as Blobs inside IndexedDB — they never leave the device. */
export interface ProgressPhotoRecord extends BaseRecord, LocalDayContext {
  profileId: string;
  blob: Blob;
  mimeType: string;
  viewAngle: "front" | "side" | "back" | "other";
  note: string | null;
}
