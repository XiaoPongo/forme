# FORME — Build Status

Last updated: 2026-12-02 — **PWA-only rebuild** + documentation-consistency pass complete
on top of the Phase 4 product.
This document is the authoritative record of what works, what was verified, and what is
honestly still limited. Everything below was executed against the actual source in this
repository; no numbers are carried over from earlier phases' summaries.

## What this rebuild was

FORME was audited from its source archive and consolidated into a lean, production-ready
**PWA-only** application. The audit found the codebase already free of native Android and
Capacitor code (verified: no Capacitor/Gradle/Android dependencies in `package.json` or
lockfiles, no native directories in the working tree, no native-only source files anywhere
in git history, no static-export workarounds in `next.config.ts` — dynamic routes
(`/exercises/[slug]`, `/workouts/day/[dayIndex]`, `/workouts/history/[sessionId]`) work as
normal Next.js routes). The rebuild therefore preserved the architecture and fixed real
defects instead of rewriting working modules.

**Removed during the rebuild** (verified unused before deletion):

- `scripts/patch-e2e.py`, `scripts/preflight-patch.py` — one-off source-patching scripts,
  referenced nowhere.
- `src/modules/progression/` — stale scaffold (status "foundation") whose declared scope
  (progression rules, PR detection) has been implemented and unit-tested inside
  `modules/workout-engine/` (`progression.ts`, `pr-detection.ts`) since Phase 2B; nothing
  imported it. ARCHITECTURE.md's module table updated accordingly.
- `docs/PHASE-2B-2C-3-PLAN.md` — superseded milestone plan, referenced nowhere; the live
  documentation is README / ARCHITECTURE / DATA_MODEL / DEVELOPMENT_GUIDELINES / this file.
- `bun.lock` — the project uses npm (`package-lock.json`); a stray second lockfile invites
  divergent installs.
- `tsconfig.tsbuildinfo` — committed build artifact (gitignored pattern already existed).
- Stale doc claims: README described the app as "Android-first" with Phase-1 test counts and
  claimed Recharts was not installed (it is, and used by the Phase 4 analytics); module
  manifests for recovery/hydration/sleep/analytics said "foundation" although those modules
  shipped and are e2e-verified. `core/rules/README.md` now documents where the rules
  actually live.

## Verification summary (this rebuild, Node 24, Chromium via Playwright 1.65)

| Gate | Result |
| --- | --- |
| `npm run typecheck` (next typegen + tsc strict) | ✅ PASS |
| `npm run lint` (eslint 9 flat config, `--max-warnings 0`) | ✅ PASS — 0 errors, 0 warnings |
| `npm run test` (Vitest + fake-indexeddb) | ✅ **206/206**, 23 files |
| `npm run build` (Next 16 production, Turbopack) | ✅ PASS — all 19 routes compiled, SW at `/serwist/sw.js` |
| `npm run test:e2e` (Playwright, production build, mobile + desktop Chromium) | ✅ **80/80** in one full-suite pass (2.8 min on this machine with parallel workers; 13 min when constrained to a single worker) |

E2E covers: onboarding → programme → workout execution → summary → history → progress
(both viewports), offline workout execution with the browser HTTP cache disabled via CDP,
offline exercise images and library, PWA offline navigation + `/~offline` fallback, SW
update lifecycle (wait → approve → reload exactly once), exercise import/search/filters,
lifestyle logging (cardio/hydration/sleep), export/restore, notification permission denial,
layout integrity at 375 px, all primary routes.

Note on the first run: the archive's shipped state actually failed **26 of 80** e2e tests.
The recorded "50/50" in the previous BUILD_STATUS.md predated a partial "BUILD YOURSELF"
rebrand and other late edits that were never re-verified. Every failure was diagnosed,
classified (product bug vs. stale test expectation), fixed and re-run — details below.

## Fixed in this rebuild (each was a real defect, verified by a failing test before the fix)

1. **Photo export produced no image data** — `exportUserData` mapped photos with an
   un-awaited `blobToBase64(p.blob)`, so `blobBase64` was a Promise; `JSON.stringify`
   rendered it as `{}` and opt-in exports silently lost every photo (import then skipped
   them as invalid). Fixed (`await` + an isomorphic `arrayBuffer()`/`btoa` encoder that also
   works in the Node test environment). Import no longer persists the transient base64
   payload into IndexedDB (it would have doubled photo storage). Regression coverage: the
   unit suite now asserts a real base64 payload and round-trips a photo through a second
   database byte-for-byte (`tests/unit/export-import.test.ts`, 9 tests).
2. **"Clear image cache" deleted the whole offline shell** — the Settings danger zone
   removed every cache whose name contained "forme"/"media", including `forme-pages-v1` and
   the precache, breaking offline startup until a new SW version installed, and left
   `exerciseMedia.localCacheKey` flags lying about availability. It now uses the media
   manager's `removeAllMediaCache` — deletes only `forme-media-v1` entries, clears the stale
   DB flags, reports the count, never touches personal records.
3. **"Delete all data" raced against Dexie** — `indexedDB.deleteDatabase()` was fired
   without closing the open connection or awaiting the request, so the deletion could be
   blocked or outlived by the running app. It now closes the Dexie connection, awaits the
   delete (resolving on success/error/blocked), clears all caches AND the versioned
   localStorage keys, then reloads.
4. **Fresh-visitor home page had no `<h1>`** — the not-onboarded branch rendered only the
   CTA button, breaking heading navigation and nine e2e assertions (routes, offline shell,
   update lifecycle). The home header now renders on every state.
5. **Duplicate `<h1>` on /progress** — the hub and the per-exercise tab each rendered an
   h1 "Progress" (strict-mode violation + invalid heading outline). `PageHeader` gained a
   `headingLevel` prop; tab content renders h2.
6. **/activity had no `<h1>` in its "No profile yet" / "Storage unavailable" states** —
   the page header only rendered for onboarded users. Both early returns now include the
   standard Activity header.
7. **"Skip this session" confirmation raced the pointer reload** — the note was set before
   `load()` completed, so the UI confirmed a skip while still showing the old schedule
   (multi-miss e2e caught it deterministically). The note now renders after the reload.

Test-side corrections (the shipped copy is the source of truth — a partial "FORME — BUILD
YOURSELF" rebrand landed after the last recorded e2e run): routes/onboarding/home heading
expectations, honest empty-state copy on /workouts, /progress, /activity, the exercise
search field label, the import status count (the mock fixture carries 8 image variants, not
4), the sleep-log date arithmetic (`getDate() - 1` produced day "00" when run on the 1st of
a month — this rebuild's run date), and a strict-mode `getByText("Training profile")`
substring collision on /profile.

## Feature matrix (all carried over from the archive — nothing removed)

| Feature | Unit | E2E |
| --- | --- | --- |
| Onboarding (7 steps) → training profile, idempotent | ✅ | ✅ |
| Programme generation (deterministic engine, profiles A–F) | ✅ | ✅ |
| Programme view: split, days, regenerate-as-new-version, version restore, skip-session | ✅ | ✅ |
| Workout preview editing (replace/remove/add/reorder/edit targets) | — | ✅ |
| Workout execution: set logging by type, rest timer, pause/resume, rest cues (Web Audio + vibration, off by default) | ✅ | ✅ |
| Interrupted-session resume (reload mid-workout) | ✅ | ✅ |
| Completion: inline summary, PR detection (guarded e1RM), schedule pointer | ✅ | ✅ |
| History: list + calendar + set-by-set + explicit edit | — | ✅ |
| Offline workout execution (reload, log, finish, history offline) | — | ✅ (HTTP cache disabled) |
| Strength analytics: weekly volume/sets, movement-pattern distribution, streak, exercise progression, est-1RM | ✅ | ✅ |
| Cardio logging (10 activities, derived pace) + activity-scoped PRs and trends | ✅ | ✅ |
| Body analytics: weight/waist/body-fat trends + photo timeline (local blobs) | ✅ | ✅ |
| Consistency: sessions/week vs planned cadence, week streaks, neutral language | ✅ | ✅ |
| Coach engine: 10 conservative rules incl. volume.trend, coverage.gap, recovery.observe, deload.consider | ✅ | ✅ |
| Recovery check-in, sleep, hydration (+target) | ✅ | ✅ |
| Measurements (weight/waist) + progress photos (local blobs) | ✅ | ✅ |
| Exercise catalogue import/refresh (RepDB), library filters/sorts/thumbnails, detail + attribution | ✅ | ✅ |
| Media manager (group download, retry, removal, usage) | ✅ | ✅ |
| Export/import: validation, preview, conflicts, consent, photos opt-in + byte-for-byte restore | ✅ (9 tests) | ✅ |
| Schema migrations v2→v3→v4 incl. curated backfill + corrupt-row recovery | ✅ | ✅ |
| PWA: precache, bounded media/pages caches, update lifecycle, offline navigation, `/~offline` | — | ✅ |
| Local notifications (schedule core, quiet hours, dedupe, hydration buckets) + honest platform note | ✅ | ✅ (denied-permission path) |
| Settings: appearance, units, storage status + persist request, danger zone, week start | ✅ | ✅ |
| Accessibility: 44px targets, focus-visible, reduced motion, aria-current, chart summaries | — | ✅ (layout spec) |

## PWA requirement check (brief §5/§6, verified in code and/or e2e)

| Requirement | Status |
| --- | --- |
| Installable, valid manifest (`/manifest.webmanifest`, standalone, maskable icons) | ✅ |
| Working service worker (Serwist, `/serwist/sw.js`, production-only registration) | ✅ |
| Offline application shell (precache + network-first navigations + `/~offline`) | ✅ e2e |
| IndexedDB user data, preserved across reloads | ✅ e2e |
| Offline workout execution and logging | ✅ e2e (HTTP cache disabled) |
| Efficient exercise-imagery caching (dedicated bounded cache, lazy pre-warm, first-match route ordering) | ✅ unit + e2e |
| Graceful failed-network handling (`/~offline`, narrated import failures, error/not-found pages) | ✅ |
| Persistent storage requested only by explicit Settings action, best-effort | ✅ |
| Quota errors handled safely (`purgeOnQuotaError` on both runtime caches, typed `DataError`, never auto-deletes) | ✅ |
| Clearing cached images never deletes personal records | ✅ (media manager contract + unit tests) |
| No blind caching of server/RSC responses (navigation route matches `mode === "navigate"` only; user data never touches the network) | ✅ |
| Browser Notification API + in-app reminders fallback + `navigator.vibrate` where supported + honest limitations | ✅ (local-only; no push server by design) |

## Known limitations (honest)

1. **Reminders fire only while a FORME tab is open.** Closed-app notifications require a
   push server (Web Push + VAPID at minimum); FORME deliberately ships no backend. The
   Settings card states this.
2. **iOS Safari does not support `navigator.vibrate`** — the rest-timer vibration cue
   silently no-ops there; the audio cue works after a user gesture.
3. **Estimated 1RM is an estimate** (Epley, RIR-adjusted, ≤12 effective reps), always
   labelled, and never auto-changes prescriptions.
4. **Movement-pattern coverage is 434/708 curated entries by design**; unclassified
   exercises are selected via labelled muscle-fallback and never claimed as pattern parity.
5. **Rest-day reminders are deliberately absent** (quiet hours + no-guilt design).
6. **Multi-profile and nutrition remain intentionally excluded** (schema carries
   `profileId` everywhere; nutrition out of scope by product decision).
7. **`src/locales/` (en/hi) is unwired i18n scaffolding** with a documented activation
   contract; the UI is English-only.
8. **E2E runtime varies with available cores** (2.8 min with parallel workers on this
   machine; ~13 min pinned to one worker). CI should budget accordingly.
9. Timezone changes re-derive reminder keys from the device-local date; a move can re-show
   at most one reminder per type on the day of the move.

## Documentation-consistency pass (2026-12-02, no code/schema/dependency changes)

- **ARCHITECTURE.md §9 corrected** — it claimed backup/restore was "intentionally not
  implemented"; export/import is implemented and verified. §9 now documents the real
  boundary (user-owned records only, RepDB catalogue excluded, per-record validation,
  explicit conflict consent, photos opt-in, byte-for-byte restore). The §1 layer diagram,
  §2 module intro, §4 (active-workout store vs the persisted `workout.activeSessionState`
  setting) and §6 (esbuild externalisation) were aligned with the actual implementation.
- **DATA_MODEL.md corrected** — header said "schema version 2" while its own history table
  said v4; the table list was missing the two v3 tables (`trainingProfiles`,
  `cardioSessions`); the `appSettings` key list was outdated. Now: schema v4, **25 tables**,
  all 10 real settings keys, one merged version-history section.
- **PRODUCT_COMPLETION_PLAN.md marked HISTORICAL** — a prominent banner and a legend on the
  classification table make explicit that its "missing / Not implemented" rows describe the
  2026-11-26 audit baseline, not the shipped app; a duplicated stage checklist was removed.
- **package.json description updated** (was "Phase 0 & Phase 1 foundation"). No dependency,
  name or version changes.
- **Supporting READMEs aligned** — `modules/workout-engine/README.md` described the fully
  implemented engine as "implementation pending" (rewritten to the shipped surface);
  `modules/exercises`, `lib/db`, `core/domain` and DEVELOPMENT_GUIDELINES wording updated;
  table count corrected everywhere (23 → 25, with DATA_MODEL's v1 row correctly kept at 23).
- Re-verified after the pass: typecheck ✅ · lint ✅ (0/0) · unit ✅ **206/206**.

## Outstanding work

Nothing blocking. Candidate future work, in rough order of value: wired i18n using the
existing locale scaffolding; a long-running media-eviction soak test (bounds are unit- and
e2e-tested but not aged 180 days); a rapid-double-click dedicated e2e (double-submit is
guarded by disabled-while-saving states and idempotent upserts today).
