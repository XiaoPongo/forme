# FORME — Data Model

Schema version **4** (Dexie / IndexedDB, database name `forme`). Version 1 shipped with Phase 1 and is frozen; version 2 (Phase 1.1) added FORME taxonomy indexes to `exercises` and a unique equipment identity; version 3 (Phase 2B/2C) added `trainingProfiles` + `cardioSessions` and the curated movement-pattern backfill; version 4 (Phase 3.1) added the missing `[profileId+localDate]` compound indexes on the wellbeing tables. Full history below — all migrations are non-destructive.

Conventions:
- `id` — UUID for user records; catalogue rows use deterministic ids (`cat:<slug>` for catalogue equipment) or our own UUID with `source` + `sourceId` identifying the origin.
- Timestamps — ISO 8601 UTC strings (`createdAt`, `updatedAt`).
- Day-based records — `localDate` (`YYYY-MM-DD`, user's timezone) + `utcOffsetMinutes` (minutes EAST of UTC, IST = 330) captured at write time.
- Every user record carries `profileId` (multi-profile ready).
- Canonical units: kilograms, centimetres, millilitres; display converts via `core/domain/units.ts`.

Catalogue data (`exercises`, `exerciseMedia`, `exerciseRelations`, catalogue-scoped `equipment`) is **separated** from user data and refreshed by upsert only — historical workout records keep stable `exerciseId` references; discontinued catalogue entries are flagged `isDeprecated`, never deleted. Media rows are reconciled by identity (`exerciseId + variant + remoteUrl`) so cached-image references (`localCacheKey`) survive refreshes.

## Exercise taxonomy (schema v2)

Source facts and FORME normalisation are kept apart on `ExerciseRecord`:

- Source facts: `description`, `isUnilateral`, `isBodyweight`, `sourceMeta` (raw source strings, verbatim).
- FORME normalisation (deterministic rules in `core/domain/taxonomy.ts`, `null` when unknown):
  - `movementPattern` — one of `horizontal_push | vertical_push | horizontal_pull | vertical_pull | squat | hinge | lunge | carry | rotation | anti_rotation | flexion | extension | cardio | mobility`. Rule: `cardio`/`mobility` categories map 1:1; everything else stays `null` (never invented).
  - `exerciseType` — `compound_strength | isolation_strength | stretch | cardio | mobility | other` (derived from category + declared mechanic).
  - `impactLevel` — `low | medium | high | null` (no source publishes it; FORME-side).
  - `progressionFamily` — engine/user-assigned grouping, `null` until curated.
- `canonicalEquipmentIds` — stable `cat:<slug>` ids matching `equipmentSlugs`.

Indexes added in v2: `movementPattern`, `exerciseType`, `progressionFamily` on `exercises`; unique `&[scope+slug]` on `equipment`.

## Tables (25)

| # | Table | Purpose | Key indexes |
| --- | --- | --- | --- |
| 1 | `profiles` | Local profiles | `id`, `createdAt` |
| 2 | `goals` | Training goals | `profileId`, `status`, `startDate` |
| 3 | `equipment` | Catalogue + user-owned equipment (`scope`) | `[scope+profileId]`, `&[scope+slug]` (unique, v2), `slug`, `category` |
| 4 | `exercises` | Normalised catalogue/user exercises + FORME taxonomy | `&[source+sourceId]` (unique), `category`, `bodyPart`, `isDeprecated`, `movementPattern`, `exerciseType`, `progressionFamily` (v2) |
| 5 | `exerciseMedia` | Image/video rows per exercise (identity + `localCacheKey`) | `exerciseId` |
| 6 | `exerciseRelations` | alternative/progression/regression links | `exerciseId`, `relatedExerciseId` |
| 7 | `workoutPlans` | Plans (draft/active/archived) | `profileId`, `status` |
| 8 | `workoutDays` | Days within a plan | `&[planId+dayIndex]` (unique), `planId` |
| 9 | `workoutSessions` | Sessions (active/completed/abandoned) + local-day context | `profileId`, `status`, `startedAt`, `localDate` |
| 10 | `workoutExercises` | Exercises within a session (ordered) | `[sessionId+orderIndex]`, `sessionId`, `exerciseId` |
| 11 | `workoutSets` | Set-by-set logging (weight/reps/RPE/duration/distance) | `sessionExerciseId`, `completedAt` |
| 12 | `exerciseProgress` | Derived snapshots (best weight, e1RM, volume) | `[profileId+exerciseId]` |
| 13 | `weightEntries` | One entry per profile per local day | `&[profileId+localDate]` (unique) — re-log updates |
| 14 | `bodyMeasurements` | Circumferences by site | `[profileId+site]`, `localDate` |
| 15 | `bodyFatEntries` | Body-fat by method (caliper/BIA/DEXA/other) | `profileId`, `localDate` |
| 16 | `progressPhotos` | Photo Blobs, stored in-IDB only | `profileId`, `localDate` |
| 17 | `recoveryEntries` | Soreness/fatigue/motivation/stress (1–5) | `profileId`, `localDate` |
| 18 | `sleepEntries` | Night windows + duration + quality | `profileId`, `localDate` |
| 19 | `hydrationEntries` | Individual drink events | `profileId`, `localDate`, `loggedAt` |
| 20 | `personalRecords` | PRs with provenance (`achievedAt`, `workoutSessionId`) | `[profileId+exerciseId]`, `achievedAt` |
| 21 | `coachInsights` | Deterministic, dismissible rule outputs (rule id + payload) | `profileId`, `kind`, `generatedAt` |
| 22 | `notifications` | Local reminders (no push) | `profileId`, `kind`, `createdAt` |
| 23 | `appSettings` | Validated key/value settings (incl. catalogue provenance) | `key` (primary) |
| 24 | `trainingProfiles` | One training personalisation row per profile (added v3) | `&profileId` (unique) |
| 25 | `cardioSessions` | Standalone cardio sessions — activity, duration, distance, optional HR/notes (added v3) | `profileId`, `localDate`, `startedAt` |

`appSettings` keys (per-key Zod schemas in `core/validation/settings.ts`): `profile.currentProfileId`, `onboarding.completedAt`, `exerciseCatalogue.meta`, `hydration.dailyTargetMl`, `workout.activeSessionState`, `workout.scheduleState`, `notifications.config`, `notifications.fired`, `app.weekStartDay`, `workout.restCues`. Theme is deliberately NOT here — see DEVELOPMENT_GUIDELINES.md.

## Transaction boundaries

- Profile bootstrap / onboarding: `profiles` + `appSettings` (current profile + completion stamp) — one tx; the profile existence check runs INSIDE the transaction, so concurrent onboarding attempts cannot create duplicates.
- Session creation: `workoutSessions` + `workoutExercises` — one tx.
- Catalogue import: `exercises` + `exerciseMedia` + `exerciseRelations` + catalogue `equipment` + `appSettings` provenance — ONE tx (atomic; tested rollback).

## Storage protection

`lib/storage/storage-status.ts` exposes typed storage status (support, persistence state, usage/quota). Persistence is requested only by an explicit user action in Settings and is best-effort; FORME never deletes data to free space and distinguishes the exercise image cache from personal records.

## Record relationships

```
profiles 1──* workoutSessions *──1 exercises (via workoutExercises.exerciseId)
                  │
                  └──* workoutExercises 1──* workoutSets
workoutPlans 1──* workoutDays (referenced optionally by sessions)
exercises 1──* exerciseMedia / exerciseRelations
profiles 1──* weightEntries / bodyMeasurements / bodyFatEntries /
              progressPhotos / recoveryEntries / sleepEntries /
              hydrationEntries / personalRecords / goals / coachInsights
equipment (catalogue) 1──* exercises (via canonicalEquipmentIds)
```

## Migration policy

1. Never edit an existing version block; append `this.version(n).stores().upgrade()`.
2. New tables always ship as a new version.
3. Destructive changes require copy-forward upgrades inside the upgrade tx.
4. Bump `DB_SCHEMA_VERSION` and update this document in the same commit.
Full policy: `src/lib/db/schema.ts`.

## Schema version history

| Version | Change |
| --- | --- |
| 1 | Initial 23-table schema (Phase 1) |
| 2 | FORME taxonomy indexes on exercises + unique `[scope+slug]` on equipment; deterministic field backfill (Phase 1.1). Pre-release context: the schema had not shipped to real users, so a clean reset was an option — the upgrade was implemented anyway as the reference pattern for all future migrations |
| 3 | `trainingProfiles` (`&profileId`) + `cardioSessions`; curated movement-pattern backfill onto existing catalogue rows (Phase 2B/2C) |
| 4 | Compound indexes `[profileId+localDate]` on `recoveryEntries` and `hydrationEntries` — index-only upgrade; fixes the SchemaError that surfaced as "Storage unavailable" on /activity (Phase 3.1) |

Migration rule (enforced after a Phase 3.1 fix): version blocks use LITERAL
numbers (`this.version(2)`), never the shared `DB_SCHEMA_VERSION` constant —
re-registering an upgrade at the current version silently reorders the chain
whenever the constant is bumped.
