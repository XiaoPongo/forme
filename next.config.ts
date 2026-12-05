import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

/**
 * PWA: Serwist with the Turbopack pipeline (Next.js 16 builds with Turbopack
 * by default). On this pipeline `withSerwist` only marks esbuild as an external
 * server package; the service-worker source (`src/app/sw.ts`) is compiled and
 * served by the route handler in `src/app/serwist/[path]/route.ts` at
 * `/serwist/sw.js`, with the build-time precache manifest injected.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
};

export default withSerwist(nextConfig);
