import type { ReactNode } from "react";
import { BottomNav } from "@/components/navigation/bottom-nav";
import { SideNav } from "@/components/navigation/side-nav";
import { UpdateBanner } from "@/components/navigation/update-banner";

/**
 * Responsive application shell:
 * - mobile: fixed bottom navigation + safe-area padding, content column capped at 640px;
 * - desktop (md+): fixed left sidebar, content area beside it.
 *
 * Server component — the navs are the only client islands.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh md:pl-60">
      <SideNav />
      <main id="main-content" className="page-column px-4 pb-28 pt-6 sm:px-6 md:pb-16 md:pt-10">
        {children}
      </main>
      <BottomNav />
      <UpdateBanner />
    </div>
  );
}
