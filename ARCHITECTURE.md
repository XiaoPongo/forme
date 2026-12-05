# FORME — Architecture

Phase 4 (complete product) on the Phase 3.1 stabilised foundation. This document
describes how the app is structured, why each decision was made, and what future
changes must not break.

## 1. Application layers

```
┌─────────────────────────────────────────────────────────────┐
│  UI (src/app routes, src/components)                        │
│  Server components by default; client islands for           │
│  interactivity (theme, nav, onboarding, settings).          │
├─────────────────────────────────────────────────────────────┤
│  Stores (src/stores) — Zustand                              │
│  Ephemeral client state only. Never a copy of DB data.      │
├─────────────────────────────────────────────────────────────┤
│  Repositories (src/lib/repositories)                        │
│  THE ONLY interface to persistence. Validate at the         │
│  boundary (Zod), throw typed DataError, run transactions.   │
├─────────────────────────────────────────────────────────────┤
│  Database (src/lib/db) — Dexie/IndexedDB                    │
│  25 tables, schema versioning, catalogue/user separation.   │
├─────────────────────────────────────────────────────────────┤
│  Domain & rules (src/core)                                  │
│  Pure functions: records, local-day math, units, theme      │
│  resolution. Business rules live in their owning modules    │
│  (workout-engine, analytics); core/rules holds the contract │
│  for module-independent rules.                              │
└─────────────────────────────────────────────────────────────┘
```

Dependency rule: **imports point downward only.** `core` imports nothing from
`lib`/`stores`/`components`; repositories import `core` + `db`; stores import
`core`; components import repositories (through dynamic import in client
islands) and stores — never Dexie directly.

## 2. Module boundaries

`src/modules/*` groups feature work; each module has an `index.ts`
exporting a typed `MODULE_INFO` manifest (id, title, summary, phase, status)
plus its real public surface, and a README stating its contract.

| Module | Phase | Status | Owns |
| --- | --- | --- | --- |
| profile | 1 | active | onboarding write path, current-profile resolution |
| exercises | 2 | active | RepDB adapter, import boundary, library UI, media manager |
| workout-engine | 2 | active | plan generation, session tracking, progression + PR detection, coach rules |
| recovery / hydration / sleep | 3 | active | daily wellbeing records, check-ins, hydration target |
| measurements | 3 | active | weight/body-fat/photos persistence + timeline |
| analytics | 4 | active | trends, weekly volume, consistency from user data only |
| notifications | 4 | active | local reminders (no push), coach-insight storage |

Progression and PR detection are part of `workout-engine` (there is no
separate `progression` module).

Modules may only communicate through repositories and pure functions in
`core/rules` — no cross-importing UI.

## 3. Data flow

**Write path (example: onboarding)**

```
Onboarding page (client island)
  → ProfileRepository.create(input)        [Zod validation]
    → profileTransaction (profiles + appSettings)
  → SettingsRepository.setOnboardingCompletedAt()
  → useOnboardingStore.setStep('done')     [persisted wizard position]
```

**Read path (example: profile page)**

```
Profile page (client island, dynamic import)
  → repos.profiles.getCurrent()
    → readSettingValidated(currentProfileId) → profiles.get(id)
  → render real record or intentional empty state
```

Every read that can fail surfaces one of: real data, an explicit empty state,
or an explicit "storage unavailable" state. Nothing is fabricated.

## 4. State management (Zustand)

Only for state that is **not durable user data**:

- `prefs.store` — theme preference (localStorage `forme.preferences.v1`,
  `skipHydration` + explicit rehydrate in `AppProviders`; the inline bootstrap
  script in `layout.tsx` applies the theme pre-paint, so there is no FOUC and
  no hydration mismatch).
- `onboarding.store` — wizard position (localStorage; the durable result of
  onboarding lives in IndexedDB).
- `ui.store` — PWA update banner (session-only).
- `active-workout.store` — guarded state-machine scaffold (transitions are
  unit-tested). The execution UI does not drive this store yet: live workout
  state persists through the validated `workout.activeSessionState` app
  setting (settings repository), which is what makes resume-after-reload work.
  The store remains the future in-memory surface for that flow.

IndexedDB stays the single source of truth for records. Stores never mirror DB
rows; they hold UI facts.

## 5. Local persistence

- **IndexedDB (Dexie)** — all user records + app settings + catalogue.
  Tables and indexes: see DATA_MODEL.md. Multi-record writes run in
  transactions (`lib/db/transactions.ts`). Schema evolves only by appending
  version blocks (lib/db/schema.ts policy).
- **localStorage** — only ephemeral preferences that must exist before IDB
  opens (theme) and wizard position. Keys are versioned
  (`core/constants/storage.ts`).
- **Time context** — every day-based record stores `localDate`
  (`YYYY-MM-DD` in the user's timezone) and `utcOffsetMinutes` (east-positive)
  captured at write time; travel does not corrupt history.

## 6. Offline strategy (PWA)

- Service worker: Serwist Turbopack pipeline — source `src/app/sw.ts`, served
  at `/serwist/sw.js` with `Service-Worker-Allowed: /` (route handler sets it;
  the `withSerwist` wrapper marks esbuild as an external server package).
- Update lifecycle (Phase 1.1): `skipWaiting: false` — a downloaded worker
  WAITS; the banner's "Reload" posts `SKIP_WAITING`, the worker activates,
  claims clients and the page reloads EXACTLY ONCE (guarded
  `controllerchange` in `lib/pwa/register.ts`); "Later" defers genuinely and
  the offer re-arms on the next visit; first install claims control with NO
  reload. Verified by e2e with a real update (the test-only simulator
  `tests/e2e/fixtures/sw-update-simulator.js`, served only through the
  `FORME_E2E=1`-gated route handler `src/app/sw-update-simulator.js/route.ts`,
  registered for the same scope).
- **Precache** (build-time manifest): immutable `/_next/static/**` output,
  public icons, and the `/~offline` document (per-build revision).
- **Navigations: network-first** with 3s timeout → cache → `/~offline`
  fallback. A deployment can never strand users on a stale shell, and visited
  pages still open offline.
- **Runtime caching** (see `lib/cache/cache-policy.ts`, imported by the SW):
  CacheFirst for hashed static assets (Serwist defaults), SWR for
  images/fonts, NetworkFirst for data assets, bounded expiries everywhere.
- **Catalogue media route (Phase 2):** RepDB exercise images are served
  CACHE-FIRST from `forme-media-v1` (bounded: 1500 entries / 180 days /
  purgeOnQuotaError). The route is registered BEFORE Serwist's `defaultCache`
  — the defaults match cross-origin images generally and the FIRST matching
  route wins, so without the ordering RepDB images would land in the generic
  image cache and never open offline (verified by the offline e2e).
- **Never cached over HTTP:** user records (they never touch the network —
  all user data is IndexedDB-only), non-GET requests, `/serwist/sw.js`.
- Update flow: `updatefound` → waiting worker → non-blocking banner
  (`components/navigation/update-banner.tsx`) → `SKIP_WAITING` → reload on
  `controllerchange`.
- Registration is production-only (`lib/pwa/register.ts`) and failures are
  logged, never thrown — the app works without a SW.
- Offline verification is REAL: e2e tests disable Chromium's HTTP cache via CDP
  (`Network.setCacheDisabled`) so results can only come from the service
  worker's Cache Storage — not the browser cache or an HTTP-200 check.

## 7. Future backend integration

There is no backend, by design. The architecture keeps the door open:

1. All writes already flow through repositories — a future sync engine
   implements the same interfaces against an API, with IndexedDB as the
   offline-first write-through cache.
2. Every record carries `id` (UUID), `createdAt`/`updatedAt` — the minimum
   viable envelope for last-write-wins or CRDT sync.
3. `core/validation/transfer.ts` defines the export/import envelope
   (`app` header + per-table arrays) for backups and any future server
   transport; records are re-validated on import.
4. Multi-user/multi-profile: every user record already carries `profileId`;
   introducing profiles is a UI + current-profile switch, not a migration.
5. An optional backend must remain optional: the app must keep 100% of its
   functionality offline (product principle).

## 8. Exercise catalogue integration (RepDB)

- Source: <https://exercise-dataset.com/exercises.json> (schema_version 3,
  708 exercises) — verified 2026-11-25.
- Adapter: `modules/exercises/adapter/repdb/` — typed `ExerciseSourceAdapter`
  interface, tolerant Zod wire schemas, deterministic mapper (unknown enum
  values degrade to `null`), HTTP adapter with injectable fetch.
- Import boundary: `importRepdbCatalogue(rawJson, repos)` → validate →
  transform → `ExerciseRepository.importCatalogue` — ONE transaction covering
  exercises, media, relations, catalogue equipment AND provenance
  (`exerciseCatalogue.meta`); invalid provenance rolls the whole import back.
  Upsert-only: stable ids, disappeared entries flagged `isDeprecated`, never
  deleted. Media is reconciled by identity (`exerciseId+variant+remoteUrl`) so
  `localCacheKey` references to already-downloaded images survive refreshes;
  the Cache Storage media cache is never cleared at import.
- Taxonomy: source facts and FORME normalisation are kept apart
  (`core/domain/taxonomy.ts`); unknown classifications stay `null`; the engine
  consumes FORME fields only.
- Startup never fetches the catalogue. Phase 2 ships the explicit user
  action ("Import exercise library" on /exercises, status + refresh in
  Settings → Data & credits) via `modules/exercises/library-service.ts`
  (`runCatalogueImport` — injectable adapter, narrated download/import
  stages).
- Library service (`modules/exercises/library-service.ts`): catalogue status,
  one sorted load of all non-deprecated exercises (~708 rows) filtered
  in-memory by the UI (search, category, body part, muscle, equipment,
  difficulty), and detail resolution (media order main/start/peak, equipment
  names). Everything is offline-instant.
- Lazy media caching (`lib/cache/media-cache.ts`): on every exercise view each
  image is ensured present in `forme-media-v1` and the fact is recorded in
  `exerciseMedia.localCacheKey`. Cache key = the remote URL (shared with the
  SW route, one bounded cache). Failures (offline, CORS, storage) are
  per-asset, non-fatal, and never lie to the DB — stale keys are cleared; the
  UI shows "Available offline" / "Online only" per asset.
- License obligations (attribution, no redistribution, no generative-AI
  derivation) are encoded in `core/constants/repdb.ts` and surfaced in-app on
  the library, on every exercise detail view, and in Settings → Data &
  credits.
- e2e mocking note: the RepDB source is mocked by patching `window.fetch`
  (`tests/e2e/fixtures/repdb-mock.js`) because requests forwarded through the
  service worker's fetch handler are not interceptable by Playwright routes.

## 9. Storage protection & backup boundary

- `lib/storage/storage-status.ts` — typed storage status: support detection,
  best-effort `navigator.storage.persist()` (requested ONLY by an explicit
  Settings action), `estimate()`, quota-error recognition. The app never
  depends on persistence being granted and NEVER deletes data to free space;
  personal records (IndexedDB) and the exercise image cache are distinguished.
- **Backup/restore is implemented** (`lib/transfer/export-import.ts`,
  Settings → Export/Import): a versioned JSON envelope
  (`core/validation/transfer.ts`) carries user-owned records only — the RepDB
  catalogue is excluded by license and re-imported from its source instead.
  Import validates the envelope, then EVERY record against per-table schemas
  (invalid rows are skipped and reported, never half-written); conflicting ids
  are listed in a preview and only overwritten with explicit per-table
  consent. Progress photos are opt-in and restore byte-for-byte (blobs ↔
  base64 in the envelope). One transaction per table — no partial imports.
  The exported file IS the user's backup.

## 10. Design system

Design tokens live in `src/app/globals.css` (Tailwind 4 `@theme inline`):
semantic colour variables for light/dark (`:root` / `.dark`), editorial serif
display stack + system sans body, restrained radius/shadow scales, safe-area
and content-column primitives, `prefers-reduced-motion` handling. Theme
classes are applied pre-paint by an inline script; the provider owns changes
afterwards and keeps the `theme-color` meta in sync (Android chrome tint).

## Phase 3.1 stabilisation notes

- **Every page-level load catch logs** (`console.error`) and the activity page
  renders the underlying message — silent catches previously masked a deterministic
  schema bug as "intermittent Storage unavailable".
- **Finishing a workout renders the summary inline** on the execution page;
  post-workout navigation uses full-document navigations (`window.location.assign`)
  because the service worker can serve cached documents offline while
  `router.push` requires an RSC fetch that fails without network.
- **E2E determinism**: global expect timeout 15s, URL assertions before ambiguous
  heading assertions, role=heading route checks, pageerror guard on the main
  journey, and e2e fixtures use only REAL curated RepDB slugs (fixtures that
  invent ids silently break curated-backfill assertions).

## Phase 4 architecture notes

- **Analytics** (`src/modules/analytics/compute.ts`) is PURE and unit-tested: week
  buckets (configurable week start), pattern distribution, activity-scoped cardio
  PRs/trends, comparisons. Components only fetch + render. Only stored completed
  sets contribute (the workout repo stores no uncompleted sets).
- **Coach rules** (`coach-rules.ts`) are pure with explicit minimum-history gates;
  `coach.ts` persists insights through the existing 24h-dedupe. Nothing rewrites
  programmes; the message text says so.
- **Notifications** are local-only: `schedule-core.ts` (pure) + `client.ts` (repos,
  Notification API) + a daemon component in the root layout. Reminder dedupe keys
  embed the local date → timezone changes cannot double-fire the same slot.
- **Programme restore** reuses the existing archive convention (status swap in one
  transaction); the schedule pointer resets to day 0, which the UI explains.
- **Session notes** reuse the existing `notes` column (non-indexed; no schema bump).
- Settings additions (`notifications.config`, `notifications.fired`,
  `app.weekStartDay`, `workout.restCues`) follow the validated APP_SETTINGS_SCHEMAS
  pattern; the settings value-type map and Zod schemas were extended in lockstep.
