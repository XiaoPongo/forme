# lib/cache

HTTP cache policy for the service worker. The policy lives in
`cache-policy.ts` and is imported directly by `src/app/sw.ts` — documentation
and implementation cannot drift apart.

What is cached where:

| Content | Strategy | Cache | Bound |
| --- | --- | --- | --- |
| Document navigations | Network-first (3s timeout) | `forme-pages-v1` | 32 entries, 14 days |
| Hashed build output `/_next/static` | Cache-first | `next-static-js-assets` (Serwist default) | expiry |
| Fonts | Cache-first / SWR | Serwist defaults | expiry |
| Images | Stale-while-revalidate | Serwist defaults | expiry |
| Exercise media (future) | Cache-first | `forme-media-v1` | 1500 entries, 180 days |
| User data | **never** — IndexedDB only | — | — |

Rationale and invariants are documented in `cache-policy.ts` and ARCHITECTURE.md.
