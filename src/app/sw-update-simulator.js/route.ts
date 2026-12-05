import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * TEST-ONLY endpoint — serves the service-worker update simulator used by the
 * Playwright "update lifecycle" e2e test (registering a byte-different script
 * for an existing scope runs the spec's update algorithm on that
 * registration, and with `skipWaiting: false` the new worker waits).
 *
 * This is deliberately NOT a production asset:
 * - No static file ships in `public/`; the simulator source lives in
 *   `tests/e2e/fixtures/sw-update-simulator.js`.
 * - The route responds 404 unless the Playwright webServer enables it via the
 *   `FORME_E2E=1` environment variable (see playwright.config.ts).
 * - `dynamic = "force-dynamic"` prevents Next from prerendering the 404 (or
 *   the script) at build time — the gate is evaluated on every request.
 */
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  if (process.env.FORME_E2E !== "1") {
    return new Response(null, { status: 404 });
  }
  try {
    const body = await readFile(
      path.join(process.cwd(), "tests", "e2e", "fixtures", "sw-update-simulator.js"),
      "utf8",
    );
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": "no-store",
        "Service-Worker-Allowed": "/",
      },
    });
  } catch {
    // Fixture missing (e.g. misconfigured environment) — nothing to serve.
    return new Response(null, { status: 404 });
  }
}
