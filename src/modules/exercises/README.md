# modules/exercises

Owns the exercise catalogue: source adapter, validation, transformation,
import workflow, the exercise library UI and lazy offline media caching
(Phase 2 — shipped).

## Source: RepDB (free tier)

- Catalogue: <https://exercise-dataset.com/exercises.json> — one JSON envelope,
  `schema_version: 3`, 708 exercises.
- Repository: <https://github.com/RepDB/exercise-dataset>
- License: RepDB Free Tier License v1.0 (`LICENSE-DATA.md` in that repository).

**License obligations FORME must keep (checked in code review):**

1. Visible attribution — "Exercise data by RepDB (repdb.co)" — is kept in
   README.md, in Settings → Data & credits, and on every exercise view
   (library and detail pages). `REPODB_ATTRIBUTION_LABEL` in
   `core/constants/repdb.ts` is the verbatim string.
2. No redistribution: the imported catalogue stays on-device, in-app. It must
   never be re-served as a dataset, file bundle or API.
3. No generative-AI derivation: exercise images must never be used as input or
   conditioning material for generative models.
4. Source + license are preserved on every imported record
   (`source`, `sourceId`, `sourceLicense`, media `attribution`).

## Files

- `adapter/repdb/repdb.schema.ts` — Zod validation of the wire format (tolerant
  to new fields, strict on required ones).
- `adapter/repdb/repdb.mapper.ts` — deterministic RepDB → FORME mapping
  (unknown enum values degrade to `null`, never guessed).
- `adapter/repdb/repdb.source.ts` — `ExerciseSourceAdapter` interface + HTTP
  adapter for the published JSON.
- `adapter/repdb/import-exercises.ts` — `importRepdbCatalogue(rawJson, repos)`:
  validate → transform → persist via `ExerciseRepository.importCatalogue`
  (one transaction, upsert-only) → record provenance in `appSettings`.

## Files (Phase 2 additions)

- `library-service.ts` — `runCatalogueImport` (fetch → import → status, with
  stage narration), `getCatalogueStatus`, `loadLibrary` (one sorted load of
  non-deprecated exercises + catalogue equipment), `getExerciseDetail`
  (media ordered main/start/peak, equipment resolved).
- UI: `src/components/exercises/` — `catalogue-import-card.tsx` (hero import
  card + status/refresh row), `exercise-library.tsx` (search + five filters,
  windowed list), `exercise-detail.tsx` (badges, facts, instructions, images
  with per-asset offline indicator).
- Media cache: `src/lib/cache/media-cache.ts` — `ensureExerciseMediaCached`.

## Import / refresh workflow (Phase 2 — shipped)

1. User taps "Import exercise library" (Exercises page; status + refresh in
   Settings → Data & credits).
2. UI calls `createRepdbHttpAdapter().fetchCatalogue()` — ~3 MB JSON, one-time,
   user-initiated. Never run at startup; offline users simply skip it.
3. Feed the parsed JSON into `importRepdbCatalogue(rawJson, repos)`.
4. The repository upserts: stable ids, `isDeprecated` flags for entries that
   disappeared, media rows replaced per exercise. Historical workout records
   are never touched.
5. On every exercise view, images are downloaded lazily into the media cache
   (`forme-media-v1`, see `lib/cache/cache-policy.ts`); `exerciseMedia
   .localCacheKey` records what is cached for offline use. The service worker
   serves the same cache CACHE-FIRST (route registered before `defaultCache`
   — first match wins).
6. Re-importing a newer catalogue repeats steps 2–5; nothing is deleted.

Order of delivery was deliberate: the import boundary was built, typed and
unit-tested against a fixture from the live dataset BEFORE the fetch-and-import
UI existed. Phase 2 then wired the UI to it (unit + e2e coverage, including
offline image serving with the browser HTTP cache disabled).
