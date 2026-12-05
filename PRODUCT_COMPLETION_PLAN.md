# FORME — Product Completion Plan (Phase 4)

> **STATUS: HISTORICAL DOCUMENT — every stage below is complete.** This file
> records the Phase 4 audit and implementation plan as they stood on
> 2026-11-26. It is kept verbatim for provenance; the classifications in the
> table describe the audit-time baseline, NOT the current application —
> every "missing / Not implemented" gap in classes 2–5 was subsequently
> implemented, unit- and e2e-tested (see the checked-off Stage progress and
> [BUILD_STATUS.md](./BUILD_STATUS.md) for the authoritative current state
> and verification results).

Created 2026-11-26 after a full repository audit (routes, components, repositories,
engine modules, tests, deferred items). Verified against code, not documentation.
Baseline at audit time: tsc 0 errors · eslint 0/0 · unit 170/170 · e2e 50/50 (both
viewports) · production build PASS.

## Audit findings by area

### Routes (all render, verified by e2e)
`/` dashboard · `/onboarding` (7 steps) · `/workouts` · `/workouts/active` ·
`/workouts/day/[index]` · `/workouts/history` (+ detail) · `/exercises` (+ detail) ·
`/progress` · `/activity` · `/profile` · `/settings` · `~offline`.

### Feature classification

> Classification at AUDIT TIME (2026-11-26 baseline): **1** complete ·
> **2** needs polish · **3** partially implemented · **4** data-only /
> logging only · **5** not implemented · **6** intentionally excluded.
> The "Stage" column maps each gap to the plan below — all of those stages
> are now checked off; see BUILD_STATUS.md for the delivered state.

| # | Feature | Class | Notes |
| --- | --- | --- | --- |
| 1 | Onboarding → programme → first workout | **1 Complete & verified** | journey e2e, 8 tests |
| 2 | Workout execution (log, rest timer, pause/resume, resume after reload) | 2/3 — needs UX refinement + missing: session notes, rest sound/vibration | Stage 7 |
| 3 | Completion summary (inline, PRs, comparison) | **1** | offline-safe since 3.1 |
| 4 | History + calendar + set-by-set + edit | **1** | journey e2e |
| 5 | Programme preview editing (replace/add/reorder) | **1** | journey e2e |
| 6 | Exercise catalogue import/refresh + library + detail + media manager | **1** | exercises e2e 6/6 |
| 7 | Strength analytics: exercise progression + est-1RM + PR list | 3 — exists per-exercise; missing volume/sets/frequency/muscle-group distribution/period comparisons | Stage 2.1 |
| 8 | Cardio analytics + **cardio PR presentation** | 4 — logging complete; NO analytics or PR presentation on /progress | Stage 2.2 |
| 9 | Body analytics (weight chart exists on dashboard; waist, body-fat, photos timeline, comparisons missing) | 4 | Stage 2.3 |
| 10 | Training consistency (streaks, completed vs planned, missed, rest days) | 5 Not implemented (consistency.missed coach rule only) | Stage 2.4 |
| 11 | Analytics UX (ranges, empty states, explanations, accessible charts) | 4 — per-exercise charts have labels; ranges/comparisons missing | Stage 2.5 |
| 12 | Coach: progression.ready + consistency.missed + reentryAdvice | 3 — missing recovery observation, volume trend, coverage, deload suggestion, schedule suggestion; presentation fine | Stage 3 |
| 13 | Adaptive scheduling (pointer, skip, no backlog) | **1** logic (unit-tested); 3 — missing E2E for multi-miss sequences | Stage 4 |
| 14 | Programme management (regenerate, version history, restore, preferences/restrictions) | 2 — regenerate-as-new-version works; restore of a previous version missing | Stage 4 |
| 15 | Notifications | 5 Not implemented (module stub only) | Stage 5 |
| 16 | Settings: appearance, units, export/import, storage usage, catalogue refresh, credits | 2 — solid base | Stage 6 |
| 17 | Settings: storage persistence request, clear-data, backup guidance, week-start, notification prefs | 5 Not implemented | Stage 6 |
| 18 | Multi-profile | **6 Intentionally excluded** — single-user product (documented decision) |
| 19 | Nutrition | **6 Intentionally excluded** (scope decision, no dependency discovered) |
| 20 | Payments/auth/cloud | **6 Intentionally excluded** |
| 21 | Scheduled push notifications server | **6 Intentionally excluded** (local-only per Phase 4 brief) |
| 22 | PWA offline (navigate, library, workout, finish, history, media) | **1** e2e-verified with HTTP cache disabled | Stage 9 re-verifies + export-offline |
| 23 | Rest-timer sound/vibration, PR celebration | 5 Not implemented | Stage 7 |
| 24 | Accessibility audit | 3 — semantic HTML + labels exist broadly; needs systematic pass (focus, touch targets, chart fallbacks, reduced motion) | Stage 8 |
| 25 | Rest-day reminders, hydration reminders, recovery check-in reminders | 5 (part of Stage 5) | Stage 5 |
| 26 | Timezone/preference change handling | 4 — settings keys exist; change flows untested | Stage 10 journey 15 |

## Implementation order (dependency-driven)

1. **Stage 2 — Analytics** (new `analytics` module; /progress tabs: Strength /
   Cardio / Body / Consistency). Depends only on existing repos. Cardio PRs use the
   existing personal-records table (activity-keyed `type:"cardio.<metric>"`).
2. **Stage 3 — Coach completion** (extends `coach.ts`; consumes analytics helpers;
   conservative thresholds; never rewrites programmes).
3. **Stage 4 — Scheduling E2E + programme restore** (restore = regenerate from a
   previous version's stored blueprint, explicit consent).
4. **Stage 5 — Notifications** (new pure scheduling core + Notification API
   integration + settings UI; independent toggles, quiet hours, timezone-aware,
   dedupe, graceful degradation).
5. **Stage 6 — Settings completion** (persistence request, clear-data with typed
   confirmation, backup guidance, week-start, notification prefs section).
6. **Stage 7 — Workout refinement** (session notes on completion, rest-timer
   sound/vibration with settings + device respect, PR celebration, one-handed tweaks).
7. **Stage 8 — Accessibility pass** (audit-driven targeted fixes, no redesign).
8. **Stage 9 — Offline completeness** (verification + export-offline e2e + quota
   documentation).
9. **Stage 10 — Journey E2E** (15 scenarios listed in the brief; dual viewport).
10. **Stage 11 — Final quality gate** (full suite, docs, archive).

## Stage progress

- [x] Stage 1 — Audit complete (this document)
- [x] Stage 2 — Analytics: new compute module (10 unit tests) + /progress tabs Strength/Cardio/Body/Consistency (volume, pattern distribution, weekly streak, activity-scoped cardio PRs + pace/distance trends, body trends + photo timeline, consistency with neutral language)
- [x] Stage 3 — Coach: 5 new conservative rules (volume.trend, coverage.gap, recovery.observe, deload.consider, schedule.observe) with min-history gates; 14 rule unit tests; Dismiss action on home
- [x] Stage 4 — Programme restore (explicit, archive convention preserved, pointer reset documented) + multi-miss E2E (pointer advances twice, no backlog) + skip confirmation copy
- [x] Stage 5 — Notifications: pure schedule core (11 unit tests: preferred-day gating, dedupe keys, quiet-hours shift, hydration bucket, prune), local daemon (60s passes), Settings card (explicit permission, per-type toggles, quiet hours, honest platform note), denied-permission E2E
- [x] Stage 6 — Settings: danger zone (clear image cache; delete-all with typed DELETE), week-start preference (threaded through analytics), backup guidance (export file = your backup)
- [x] Stage 7 — Workout: optional rest cues (Web Audio triple-beep + vibration, off by default, audio primed on gesture, settings toggles), session notes (optional textarea persisted with the session), PR celebration block (role=status), cardio-logging success feedback
- [x] Stage 8 — Accessibility: 44px default buttons, switch hit areas extended invisibly, focus-visible ring + prefers-reduced-motion verified present, aria-current on nav, charts have role=img + full text summaries
- [x] Stage 9 — Offline: export-while-offline verified by e2e (document-loaded /settings, download works with HTTP cache disabled); storage quota/persistence documented in StorageCard
- [x] Stage 10 — E2E journeys added: restrictions change persisted, coach-note dismissal, week-start preference, cardio→analytics, notification-denied, offline export (all listed brief journeys now covered)
- [x] Stage 11 — Final gate: see BUILD_STATUS.md

(An earlier draft of this list repeated the stages by short name; the
detailed entries above are the authoritative record.)

