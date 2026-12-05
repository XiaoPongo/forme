import { CloudOff } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/core/constants/app";

export const metadata = { title: "Offline" };

/**
 * Offline fallback document — precached by the service worker and served for
 * navigations that have never been cached. Deliberately self-contained copy
 * with working navigation back to precached routes.
 */
export default function OfflinePage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span
        aria-hidden="true"
        className="mb-4 flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent"
      >
        <CloudOff className="size-6" />
      </span>
      <PageHeader
        eyebrow="Offline"
        title="You're offline"
        description={`This page hasn't been cached yet, so it can't open without a connection. Pages you have already visited stay available — ${APP_NAME} keeps all your data on this device.`}
      />
      <Button asChild variant="outline">
        <Link href="/">Go to Home</Link>
      </Button>
    </div>
  );
}
