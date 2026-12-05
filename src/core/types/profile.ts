import type { BaseRecord, LocalDate, UnitSystem } from "./common";

/**
 * A FORME profile. Phase 1 supports a single local profile; every
 * user-generated record already carries a `profileId` so multiple profiles can
 * be introduced later without a migration of historical data.
 */
export interface ProfileRecord extends BaseRecord {
  /** Display name chosen during onboarding. */
  name: string;
  unitSystem: UnitSystem;
  /** Optional, user-declared. Never inferred. */
  sex?: "male" | "female" | "other" | null;
  birthDate?: LocalDate | null;
  /** Height in centimetres (stored metric; display converts per unitSystem). */
  heightCm?: number | null;
  /** IANA timezone name captured at profile creation (display only). */
  timezone?: string | null;
}

/** Result of the concurrency-safe onboarding ensure operation (one transaction). */
export interface EnsureProfileResult {
  profile: ProfileRecord;
  /** True when this call created the profile. */
  created: boolean;
  /** True when an existing profile was adopted and its missing completion flag was stamped (crash recovery). */
  recovered: boolean;
}
