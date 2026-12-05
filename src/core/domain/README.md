# core/domain

Pure business primitives: record factories, local-day handling, unit
conversions, theme resolution. **No React, no Dexie, no side effects** (except
`applyThemeClass`, which is the single documented DOM touchpoint and is not
used in tests).

Deterministic business rules live in their owning modules as pure functions
(progression, PR detection and coach rules in `modules/workout-engine`;
analytics aggregations in `modules/analytics`). `core/rules` holds the
contract for any future module-independent rule — see that folder's README.
They must remain pure functions taking typed inputs, so they can be
unit-tested without any database or browser.

Adding to this layer:

1. Only code every future module could share.
2. Only code that is trivially unit-testable without mocks.
3. No imports from `lib/`, `stores/`, `components/`, or `modules/`.
