import { expect, test, type Page } from "@playwright/test";

/**
 * PWA lifecycle tests — real browser behaviour, not HTTP-status smoke checks.
 *
 * The update test simulates a deployment by intercepting `/serwist/sw.js` and
 * appending a marker comment (a byte-different worker → the browser treats it
 * as a genuine update). The worker must then WAIT (skipWaiting: false), the
 * banner must appear, "Later" must defer, and "Reload" must activate + reload
 * exactly once.
 */

const SW_STATE_TIMEOUT = 20_000;

async function waitForControlled(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(
      async () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.ready;
          return reg.active?.state === "activated" && navigator.serviceWorker.controller
            ? "controlled"
            : "pending";
        }),
      { timeout: SW_STATE_TIMEOUT },
    )
    .toBe("controlled");
}


/** Disable Chromium's HTTP cache so offline tests exercise ONLY the service worker. */
async function disableHttpCache(page: Page, context: import("@playwright/test").BrowserContext): Promise<void> {
  const client = await context.newCDPSession(page);
  await client.send("Network.enable");
  await client.send("Network.setCacheDisabled", { cacheDisabled: true });
}

test.describe("PWA", () => {
  test("manifest is valid and complete", async ({ request }) => {
    const response = await request.get("/manifest.webmanifest");
    expect(response.status()).toBe(200);
    const manifest = (await response.json()) as Record<string, unknown>;
    expect(manifest.name).toContain("FORME");
    expect(manifest.short_name).toBe("FORME");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    const icons = manifest.icons as Array<{ src: string; sizes: string; type: string; purpose: string }>;
    expect(Array.isArray(icons) && icons.length >= 4).toBe(true);
    for (const icon of icons) {
      const iconResponse = await request.get(icon.src);
      expect(iconResponse.status(), `icon ${icon.src} must load`).toBe(200);
    }
  });

  test("service worker registers, activates and controls the page", async ({ page }) => {
    const swResponse = await page.request.get("/serwist/sw.js");
    expect(swResponse.status()).toBe(200);
    expect(swResponse.headers()["service-worker-allowed"]).toBe("/");

    await page.goto("/");
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const reg = await navigator.serviceWorker.ready;
            return reg.active?.state ?? "none";
          }),
        { timeout: SW_STATE_TIMEOUT },
      )
      .toBe("activated");
    await expect
      .poll(() => page.evaluate(() => (navigator.serviceWorker.controller ? "controlled" : "none")), {
        timeout: SW_STATE_TIMEOUT,
      })
      .toBe("controlled");
  });

  test("initial installation does NOT reload the page (no update loop)", async ({ page }) => {
    await page.goto("/");
    // Marker lives in the page's JS context — a reload would wipe it. Poll
    // WITHOUT navigating: any goto would reset the marker and lie to us.
    await page.evaluate(() => {
      (window as unknown as { __formeInstallMarker?: boolean }).__formeInstallMarker = true;
    });
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const reg = await navigator.serviceWorker.ready;
            return reg.active?.state === "activated" && navigator.serviceWorker.controller
              ? "controlled"
              : "pending";
          }),
        { timeout: SW_STATE_TIMEOUT },
      )
      .toBe("controlled");
    const marker = await page.evaluate(
      () => (window as unknown as { __formeInstallMarker?: boolean }).__formeInstallMarker,
    );
    expect(marker, "the page must not reload during first installation").toBe(true);
  });

  test("visited route reopens offline with the browser HTTP cache disabled (SW is the server)", async ({
    page,
    context,
  }) => {
    await waitForControlled(page);
    await page.reload();
    await page.waitForLoadState("networkidle");
    await disableHttpCache(page, context);
    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("FORME");
    } finally {
      await context.setOffline(false);
    }
  });

  test("precache includes the offline fallback page", async ({ page }) => {
    await waitForControlled(page);
    const hasOffline = await page.evaluate(async () => {
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        if ((await cache.keys()).some((r) => new URL(r.url).pathname === "/~offline")) return true;
      }
      return false;
    });
    expect(hasOffline).toBe(true);
  });

  test("previously visited route reopens offline (cached shell)", async ({ page, context }) => {
    await waitForControlled(page);
    // Warm the navigation cache with a REAL controlled navigation.
    await page.reload();
    await page.waitForLoadState("networkidle");

    // With the HTTP cache disabled, ONLY the service worker can serve this.
    await disableHttpCache(page, context);
    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("FORME");
    } finally {
      await context.setOffline(false);
    }
  });

  test("never-visited route offline serves the /~offline fallback", async ({ page, context }) => {
    await waitForControlled(page);
    await disableHttpCache(page, context);
    await context.setOffline(true);
    try {
      await page.goto("/onboarding");
      await expect(page.getByRole("heading", { level: 1 })).toContainText("offline");
    } finally {
      await context.setOffline(false);
    }
  });

  test("update lifecycle: worker waits for approval; Later defers; Reload activates exactly once", async ({
    page,
  }) => {
    await waitForControlled(page);
    await page.evaluate(() => {
      (window as unknown as { __formeNoAutoReload?: boolean }).__formeNoAutoReload = true;
    });

    // Trigger a REAL service-worker update: registering a different script for
    // the existing scope runs the spec's update algorithm on that
    // registration. With `skipWaiting: false` the new worker must WAIT.
    await page.evaluate(() =>
      navigator.serviceWorker.register("/sw-update-simulator.js", { scope: "/" }),
    );
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const reg = await navigator.serviceWorker.getRegistration();
            return reg?.waiting ? "waiting" : "none";
          }),
        { timeout: SW_STATE_TIMEOUT },
      )
      .toBe("waiting");

    // The banner appears; no automatic reload happened while waiting.
    await expect(page.getByTestId("update-banner")).toBeVisible({ timeout: SW_STATE_TIMEOUT });
    const markerWhileWaiting = await page.evaluate(
      () => (window as unknown as { __formeNoAutoReload?: boolean }).__formeNoAutoReload,
    );
    expect(markerWhileWaiting, "waiting workers must not force a reload").toBe(true);

    // "Later" genuinely defers: banner gone, old controller unchanged, worker still waiting.
    await page.getByRole("button", { name: "Later" }).click();
    await expect(page.getByTestId("update-banner")).toBeHidden();
    const afterLater = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return {
        waiting: reg?.waiting ? "waiting" : "none",
        controllerScript: navigator.serviceWorker.controller?.scriptURL ?? null,
      };
    });
    expect(afterLater.waiting).toBe("waiting");
    expect(afterLater.controllerScript).toContain("/serwist/sw.js");

    // Reload the page — the banner re-arms because the waiting worker
    // persists. Single reload only: an extra navigation would make the app
    // re-register /serwist/sw.js and displace the waiting simulator.
    await page.reload();
    await expect(page.getByTestId("update-banner")).toBeVisible({ timeout: SW_STATE_TIMEOUT });

    // "Reload" → activate + reload EXACTLY ONCE. A sessionStorage counter
    // armed before the click survives the reload and counts controllerchange.
    await page.evaluate(() => {
      sessionStorage.setItem("formeReloadCount", "0");
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        const current = sessionStorage.getItem("formeReloadCount") ?? "0";
        sessionStorage.setItem("formeReloadCount", String(Number(current) + 1));
      });
    });
    await page.getByRole("button", { name: "Reload" }).click();
    await expect
      .poll(
        async () => {
          try {
            return await page.evaluate(async () => {
              const reg = await navigator.serviceWorker.getRegistration();
              return {
                waiting: reg?.waiting ? "waiting" : "none",
                reloads: Number(sessionStorage.getItem("formeReloadCount") ?? "0"),
                pathname: location.pathname,
                heading: document.querySelector("h1")?.textContent ?? "none",
              };
            });
          } catch {
            // mid-reload — execution context destroyed; retry on the new document
            return { waiting: "navigating", reloads: 0, pathname: "navigating", heading: "navigating" };
          }
        },
        { timeout: SW_STATE_TIMEOUT },
      )
      .toStrictEqual({ waiting: "none", reloads: 1, pathname: "/", heading: expect.stringContaining("") });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("update strategy does not break navigation (reload twice, still controlled)", async ({
    page,
  }) => {
    await waitForControlled(page);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => (navigator.serviceWorker.controller ? "controlled" : "none")))
      .toBe("controlled");
  });
});
