import { createSerwistRoute } from "@serwist/turbopack";
import { randomUUID } from "node:crypto";

/**
 * Serves the compiled service worker at `/serwist/sw.js`.
 *
 * The precache manifest is injected at build time (`self.__SW_MANIFEST`).
 * Globs are explicitly limited to CLIENT-fetchable output — the default
 * pattern ("every js/css/html under the project") would also sweep
 * `.next/server/` and produce precache entries that cannot be fetched over
 * HTTP, which would fail the install.
 *
 * The `/~offline` document gets a per-build revision so the fallback page is
 * refreshed on every deployment.
 */
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: "src/app/sw.ts",
  globPatterns: [".next/static/**/*.{js,css,wasm}", "public/**/*.{png,svg,webp,ico,webmanifest}"],
  additionalPrecacheEntries: [{ url: "/~offline", revision: randomUUID() }],
  useNativeEsbuild: true,
});
