"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { applyServiceWorkerUpdate } from "@/components/providers/app-providers";
import { useUiStore } from "@/stores/ui.store";
import { useMounted } from "@/hooks/use-mounted";

/**
 * Non-blocking "new version available" banner for a WAITING service worker.
 * - "Reload": posts SKIP_WAITING → the worker activates → the page reloads
 *   exactly once (reloadOnControllerChange); no loop, since the reload lands
 *   on the new active version with no waiting worker.
 * - "Later": dismisses the banner only. The worker stays `waiting`, the app
 *   continues on the current version, and the offer re-arms on the next visit.
 */
export function UpdateBanner() {
  const mounted = useMounted();
  const swUpdateAvailable = useUiStore((s) => s.swUpdateAvailable);
  const dismissed = useUiStore((s) => s.swUpdateBannerDismissed);
  const dismiss = useUiStore((s) => s.dismissSwUpdateBanner);

  if (!mounted || !swUpdateAvailable || dismissed) return null;

  return (
    <div
      role="status"
      data-testid="update-banner"
      className="fixed inset-x-0 bottom-16 z-50 mx-auto flex w-[min(26rem,calc(100%-2rem))] items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 shadow-pop md:bottom-4"
    >
      <p className="text-sm">
        <span className="font-medium">New version available.</span>{" "}
        <span className="text-muted-foreground">Reload to update.</span>
      </p>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="sm" onClick={dismiss}>
          Later
        </Button>
        <Button size="sm" onClick={() => void applyServiceWorkerUpdate()}>
          <Download aria-hidden="true" className="size-4" />
          Reload
        </Button>
      </div>
    </div>
  );
}
