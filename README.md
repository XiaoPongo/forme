# FORME — BUILD YOURSELF

**FORME** is a mobile-first, offline-first fitness PWA: plan workouts, train, track progress, understand recovery — with all data stored locally on the device. No account, no backend, no fabricated metrics. Installable from the browser, fully usable offline, zero native code (no Capacitor, no Android project — a plain web app served over HTTPS).

> **Status: complete product (Phases 0–4 + stabilisation).** Verified gates:
> typecheck ✅ · lint ✅ · 206/206 unit tests ✅ · production build ✅ · Playwright e2e ✅ (incl. offline workout execution with the browser HTTP cache disabled).
> See [BUILD_STATUS.md](./BUILD_STATUS.md) for the authoritative feature matrix, test log and known limitations.

## Quick start

```bash
npm install       # install dependencies (Node ≥ 20.9, tested on Node 24)
npm run dev       # dev server (Turbopack) → http://localhost:3000
```

Production build (required for PWA/offline behaviour — the service worker only
exists in a production build):

```bash
npm run build     # next build (Turbopack) — compiles the service worker too
npm start         # serve the production build → http://localhost:3000
```

Quality gates:

```bash
npm run typecheck # next typegen + tsc --noEmit (strict)
npm run lint      # eslint 9 flat config (next/core-web-vitals + next/typescript)
npm run test      # vitest unit tests (fake-indexeddb)
npm run test:e2e  # playwright e2e (mobile + desktop Chromium, production build on :3100)
npm run verify    # typecheck + lint + test + build
npm run icons     # regenerate public/ icons from scripts/generate-icons.py
```

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack, typed routes) |
| Language | TypeScript 5.9, strict mode, `noUncheckedIndexedAccess` |
| Styling | Tailwind CSS 4 (`@theme` design tokens, class-based dark mode) |
| UI primitives | shadcn-style components (Radix Slot, CVA), Lucide icons |
| Charts | Recharts 3 (strength/cardio/body/consistency analytics) |
| Local DB | Dexie 4 (IndexedDB) — 25 tables, schema v4, append-only migrations |
| Client state | Zustand 5 (preferences, onboarding position, UI state) |
| Validation | Zod 4 at every persistence boundary |
| Dates | date-fns 4 + local-day (`localDate` + `utcOffsetMinutes`) convention |
| PWA | Serwist 9.6 Turbopack pipeline (`/serwist/sw.js`), network-first navigations, bounded caches |
| Tests | Vitest 5 (unit, fake-indexeddb), Playwright 1.65 (e2e) |
| Storage protection | Typed storage status, best-effort `navigator.storage.persist()`, quota-safe caches — never auto-deletes |

## PWA behaviour (what to expect)

- **Installable** from Chrome/Edge desktop and Android (manifest at
  `/manifest.webmanifest`, standalone display, maskable icons). On iOS, "Add
  to Home Screen" works; iOS limitations (no `navigator.vibrate`, no
  closed-app notifications) degrade gracefully.
- **Offline**: the app shell precaches at install; visited pages are cached
  network-first and served offline with a `/~offline` fallback for never-visited
  URLs. Workouts can be executed, finished and reviewed fully offline; data
  lives in IndexedDB and never touches the network.
- **Exercise images** are cached cache-first in a dedicated bounded cache
  (1500 entries / 180 days / `purgeOnQuotaError`); clearing the image cache
  never touches personal records.
- **Updates** are user-approved: a new service worker waits; the banner offers
  Reload now / Later — no forced reloads.
- **Reminders** are local-only (browser Notification API while a FORME tab is
  open). There is no push server by design, so closed-app notifications are
  explicitly not promised.

## Documentation map

| File | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Layers, module boundaries, data flow, offline strategy, RepDB integration |
| [DATA_MODEL.md](./DATA_MODEL.md) | Every table, index, schema v1→v4 history and migration policy |
| [DEVELOPMENT_GUIDELINES.md](./DEVELOPMENT_GUIDELINES.md) | Coding rules, storage decisions, accessibility, quality bar |
| [BUILD_STATUS.md](./BUILD_STATUS.md) | Current build status, verification log, known limitations |
| [PRODUCT_COMPLETION_PLAN.md](./PRODUCT_COMPLETION_PLAN.md) | HISTORICAL: the Phase 4 audit and implementation plan (all stages complete — see BUILD_STATUS.md for the current state) |

## Export & import

Settings → Export/Import ships a versioned JSON envelope
(`core/validation/transfer.ts`):

1. **User-owned records only** — profiles, training profile, goals, workout
   plans/sessions/sets, measurements, photos (opt-in), recovery/sleep/hydration,
   PRs, coach insights, notifications, app settings.
2. **RepDB catalogue excluded** — `exercises`, `exerciseMedia`,
   `exerciseRelations` and catalogue-scoped `equipment` are third-party data
   under the RepDB licence (no redistribution); they are re-imported from the
   source instead of travelling in backups.
3. **Stable ids and relationships preserved** (`profileId`, `exerciseId`,
   session/plan links) so a restore keeps history intact.
4. **Validated before writing** — the transfer envelope plus per-record
   schemas; invalid files are rejected, invalid rows are skipped and reported,
   never partially applied.
5. **Explicit consent** before overwriting conflicting ids; photos restore
   byte-for-byte (blobs ↔ base64 in the envelope).

## Exercise data — RepDB attribution

FORME's exercise catalogue is imported from the RepDB free dataset (user-initiated, Exercises → one-tap import; stored locally only):

- Data: <https://exercise-dataset.com/exercises.json> (708 exercises, schema_version 3)
- Repository: <https://github.com/RepDB/exercise-dataset>

**Exercise data by RepDB (repdb.co)** — <https://repdb.co> — used under the
[RepDB Free Tier License](https://github.com/RepDB/exercise-dataset/blob/main/LICENSE-DATA.md):
free for in-app use **with attribution**; no redistribution as a dataset; no generative-AI
derivation of images. This attribution is kept in this README, in the app's
Settings → Data & credits screen, and on every exercise view (library and detail pages).
`src/core/constants/repdb.ts` holds the verbatim strings.

## Project layout

```
src/
  app/          routes (dashboard, onboarding, workouts, exercises, progress,
                activity, profile, settings, /~offline) + manifest + service worker
  components/   layout, navigation, dashboard, workouts, exercises, progress,
                activity, profile, settings, notifications, common, ui (shadcn-style)
  modules/      profile, exercises (+RepDB adapter), workout-engine (incl.
                progression + PR detection + coach rules), recovery, hydration,
                sleep, measurements, analytics, notifications
  core/         types, constants, validation (Zod), domain (pure), rules (contract)
  lib/          db (Dexie), repositories, storage, transfer, cache policy,
                media cache/manager, pwa, utils
  stores/       zustand stores
  hooks/        use-mounted, use-media-query
  locales/      en + hi resources (i18n scaffold, not yet wired)
scripts/        curate-movement.py, generate-icons.py
tests/          unit/ (Vitest) + e2e/ (Playwright)
```

## License notes

- FORME application code: private project (no license file yet).
- Exercise catalogue/images (imported at runtime): RepDB Free Tier — attribution required, in-app use only.
