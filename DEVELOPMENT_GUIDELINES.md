# FORME — Development Guidelines

Rules that keep the foundation honest, testable and extendable. New code is
reviewed against this list.

## 1. Architecture rules

1. **UI never touches Dexie.** Components call repositories
   (`lib/repositories`) — the only persistence interface. Client islands
   dynamic-import repositories so server bundles stay lean.
2. **No business logic in presentation components.** Pure rules live in
   `core/rules` (typed in → typed out + a reason string). Modules orchestrate.
3. **Repositories do not import React** and must run in Node tests.
4. **Validation at every boundary** — Zod schemas in `core/validation`;
   repositories parse before writing and throw `DataError` with
   `VALIDATION_FAILED` (never silently repair corrupt stored values).
5. **No `any`.** Use `unknown` + narrowing; ESLint enforces
   `@typescript-eslint/no-explicit-any: error`. Strict TS with
   `noUncheckedIndexedAccess` is the baseline.
6. **Explicit errors, typed codes** — `NOT_FOUND`, `VALIDATION_FAILED`,
   `CONFLICT`, `STORAGE_UNAVAILABLE`, `UNKNOWN` (`lib/db/errors.ts`).

## 2. Data rules

1. **No fabricated data.** No seed users, no demo workouts, no invented
   metrics. Empty screens render intentional empty states that say what is
   coming and when.
2. **No silent deletion.** Nothing deletes user records automatically.
   Catalogue refresh is upsert-only (`isDeprecated` flag). The only deletions
   are explicit, confirmed user actions (Settings → danger zone), and clearing
   the exercise image cache never touches personal records.
3. **No silent repair.** A corrupt stored setting raises `VALIDATION_FAILED`
   rather than being quietly replaced.
4. **Storage decision tree:**
   - Durable user records / settings → IndexedDB via repositories.
   - Must exist before IDB opens (theme) or is transient wizard state →
     localStorage through `stores` (versioned keys in
     `core/constants/storage.ts`).
   - Session-only UI state → plain Zustand, no persistence.
5. **Day records carry `localDate` + `utcOffsetMinutes`** captured at write
   time; canonical units are metric (kg/cm/ml) — convert only for display.
6. **Multi-record writes run in transactions** (`lib/db/transactions.ts`).
7. **Schema changes only by appending a Dexie version** — see
   `lib/db/schema.ts`; update DATA_MODEL.md in the same commit.

## 3. UI rules

1. Server components by default; `"use client"` only for real interactivity
   (theme, nav active state, forms, update banner).
2. Every user-facing control either works or states what it will do and when
   (e.g. ComingSoon states with a real phase label). No decorative buttons.
3. Empty states use `components/common/empty-state.tsx` /
   `coming-soon.tsx` — honest copy, working navigation, planned list.
4. Accessibility: visible focus (`:focus-visible` ring), labelled controls,
   `aria-current="page"` on active nav, skip-to-content link, touch targets
   ≥ 44px, no zoom blocking, `prefers-reduced-motion` respected.
5. No horizontal overflow at 375px — enforced by e2e test.
6. Theme changes go through `useTheme()` (ThemeProvider owns DOM side effects;
   the pure resolver in `core/domain/theme.ts` is what tests cover).

## 4. PWA rules

1. Runtime cache policy lives in `lib/cache/cache-policy.ts` and is imported
   by `src/app/sw.ts` — documentation and implementation cannot drift.
2. Navigations are network-first; never blanket cache-first.
3. User data never passes through the HTTP cache (it never touches the
   network). `/api/` and the SW file are excluded from caching.
4. Registration is production-only and must never break the app when it fails.
5. Precache globs must match only client-fetchable output
   (`.next/static/**`, `public/**`) — see the route handler for why.

## 5. RepDB / content licensing

1. Attribution string `REPODB_ATTRIBUTION_LABEL` must stay verbatim wherever
   catalogue data is shown (README, Settings → Data & credits, exercise views).
2. Never redistribute the dataset (as files, API or derived dataset).
3. Never use exercise images for generative-AI derivation.
4. `source`, `sourceId`, `sourceLicense` and media `attribution` are written
   on every import; do not strip them.

## 6. Taxonomy & source data

1. Source facts and FORME normalisation never mix: mappers may copy declared
   facts (`isUnilateral`, `description`, `sourceMeta`) and derive normalised
   fields ONLY through `core/domain/taxonomy.ts` rules.
2. Unknown classifications stay `null`. Inventing a movement pattern or impact
   level is a review-blocking bug.
3. Canonical equipment ids are `cat:<slug>`; user equipment uses UUIDs. Never
   mix scopes.

## 7. Storage & updates

1. Never delete user data to free space — quota errors surface explicitly
   (`isQuotaExceededError`).
2. `navigator.storage.persist()` is requested only by an explicit user action
   and is best-effort; no code path may depend on it being granted.
3. The service worker must keep `skipWaiting: false`; activation happens only
   via the update banner's approval (or natural tab-close). First install
   claims clients WITHOUT reloading.
4. Test-only assets (e.g. the SW update simulator) must NOT ship as static
   files: the source lives in `tests/e2e/fixtures/` and is served through an
   env-gated route handler (`FORME_E2E=1`, set by the Playwright webServer).
   Production requests get 404.
5. Never throw expected/typed errors INSIDE a Dexie transaction scope — Dexie
   re-wraps them (name and message survive, `code` is lost). Return a sentinel
   from the scope and throw outside the transaction (see
   `ProfileRepository.ensureOnboardedProfile`).
6. IndexedDB silently DROPS boolean index keys (`true`/`false` are not valid
   keys) — a `where("isDeprecated").equals(1)` query always returns empty.
   Count/filter on boolean flags with a full scan (`.filter()`), or store a
   numeric/`0|1` field deliberately.
7. SW runtime-caching routes are first-match-wins. Source-specific routes
   (e.g. the RepDB media route) must be registered BEFORE Serwist's
   `defaultCache`, whose generic cross-origin-image route would otherwise
   swallow them and break offline serving (regression-tested).

## 8. Testing

1. Unit tests (Vitest + fake-indexeddb) cover: DB init/schema, every
   repository, validation boundaries, the RepDB mapper/import, stores,
   theme resolution, day/unit helpers.
2. e2e tests (Playwright) cover: all routes, navigation (mobile bottom nav +
   desktop sidebar), no horizontal overflow, intentional empty states,
   manifest validity, SW header, precache contents, offline shell.
3. New behaviour ships with a failing test first where practical.
4. `npm run verify` (typecheck + lint + unit + build) must pass before
   merging; e2e runs against a production build only.

## 9. Adding a module

1. Create `src/modules/<name>/` with `index.ts` exporting `MODULE_INFO` and a
   README stating the contract (see existing modules for the pattern).
2. Schema first: extend `core/types` + `core/validation` + `lib/db` with a new
   Dexie version if needed; add repositories; test them.
3. UI last: routes/components consume repositories and stores.
4. Update BUILD_STATUS.md.
