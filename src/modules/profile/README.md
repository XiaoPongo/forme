# modules/profile

Owns everything about the local profile: onboarding creation flow, current
profile resolution, profile editing (Phase 3), and future multi-profile
support (records already carry `profileId`, so nothing needs migrating).

- Persistence: `profiles` + `appSettings` (current profile id) via
  `ProfileRepository` / `SettingsRepository`.
- Onboarding UI: `src/app/onboarding/page.tsx` (Phase 1 scope: name + units +
  timezone capture).
- Editing UI (name, optional height/birthday) is Phase 3 scope; the schema and
  validation boundaries already accept those fields.

Rules for this module:
- Only repositories talk to Dexie; pages talk to repositories.
- The profile never leaves the device.
- Multiple profiles later = a `profileId` switch, not a data migration.
