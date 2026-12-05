# locales

Translation resource files for future i18n (planned with Phase 2 UI work).

Current status: the app UI is English-only in Phase 1. `en/strings.json` holds
the canonical strings; `hi/strings.json` is a started Hindi translation of the
navigation shell so the file format and key structure are proven before the
switch-on date.

Approach when activated:
1. Keys are flat and namespaced by area (`nav.home`, `home.tagline`, …).
2. The active locale is stored as a client preference (preferences store).
3. Missing keys fall back to `en` — a build check will fail on missing `en` keys.
4. No runtime dependency is added until the first non-English UI ships.
