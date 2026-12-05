import type { EnsureProfileResult } from "@/core/types/profile";
import type { ProfileInput } from "@/core/validation/profile";
import type { FormeRepositories } from "@/lib/repositories";

/** Back-compat alias — the repository returns the canonical result type. */
export type OnboardingOutcome = EnsureProfileResult;

/**
 * Onboarding write path — idempotent AND concurrency-safe (Phase 1.1.1).
 * Everything runs inside ONE readwrite transaction in
 * `ProfileRepository.ensureOnboardedProfile`: the existence check, creation,
 * current-profile pointer and completion stamp. IndexedDB serialises
 * overlapping readwrite transactions, so simultaneous onboarding attempts
 * cannot create duplicate profiles — the loser of the race adopts the
 * winner's profile.
 *
 * Guarantees:
 * 1. Retrying after an interrupted onboarding NEVER duplicates a profile.
 * 2. A profile created without a completion flag is recovered (the flag is
 *    stamped, profile data untouched).
 * 3. Existing profile data is never overwritten; submitted input is validated
 *    ONLY on the creation path.
 */
export async function ensureOnboardedProfile(
  repos: Pick<FormeRepositories, "profiles">,
  input: ProfileInput,
): Promise<OnboardingOutcome> {
  return repos.profiles.ensureOnboardedProfile(input, new Date().toISOString());
}
