import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/sw-update-simulator.js/route";

/**
 * The SW update simulator must be a TEST-ONLY asset: 404 outside the
 * Playwright environment (no production asset ships), served only when the
 * e2e webServer enables FORME_E2E=1.
 */

const ORIGINAL = process.env.FORME_E2E;

afterEach(() => {
  if (ORIGINAL === undefined) {
    delete process.env.FORME_E2E;
  } else {
    process.env.FORME_E2E = ORIGINAL;
  }
});

describe("sw-update-simulator route (test-only asset)", () => {
  it("returns 404 outside the e2e environment", async () => {
    delete process.env.FORME_E2E;
    const response = await GET();
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  });

  it("serves the simulator script only when Playwright enables FORME_E2E=1", async () => {
    process.env.FORME_E2E = "1";
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/javascript");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = await response.text();
    expect(body).toContain("SKIP_WAITING");
    expect(body).toContain("self.skipWaiting");
    expect(body).toContain("clients.claim");
  });
});
