# modules/measurements

Body metrics: weight (one entry per local day, upsert semantics), body
circumferences, body-fat by method, and progress photos.

Phase 1 delivers the working data layer (implemented + tested):

- `MeasurementRepository` — `addWeightEntry` (per-day upsert),
  `addBodyMeasurement`, `addBodyFatEntry`, list queries.
- Validation: `core/validation/measurement.ts` (plausible ranges, site slugs).
- Storage: `weightEntries` (unique `[profileId+localDate]`),
  `bodyMeasurements`, `bodyFatEntries`, `progressPhotos` (Blobs in IndexedDB —
  photos never leave the device).
- Canonical units are metric (kg/cm/ml); display converts via
  `core/domain/units.ts` per profile.unitSystem.

Phase 3 adds the UI: entry forms on the Progress page, trends, and photo
capture. No fabricated demo data will ever be seeded — the screens start
empty, like the rest of FORME.
