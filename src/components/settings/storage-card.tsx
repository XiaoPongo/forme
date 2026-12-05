"use client";

import { useCallback, useEffect, useState } from "react";
import { HardDrive, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getStorageStatus,
  requestPersistentStorage,
  type StorageStatus,
} from "@/lib/storage/storage-status";
import { useMounted } from "@/hooks/use-mounted";

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return "unknown";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const PERSISTENCE_LABEL: Record<StorageStatus["persisted"], string> = {
  granted: "Persistent — granted",
  denied: "Best-effort (not marked persistent)",
  unsupported: "Not supported by this browser",
  unknown: "Checking…",
};

/**
 * Settings → Storage status. Real state from the Storage Protection service:
 * persistence is best-effort and requested only by this explicit button —
 * the app never depends on it and never deletes data to free space.
 */
export function StorageCard() {
  const mounted = useMounted();
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [requesting, setRequesting] = useState(false);

  const refresh = useCallback(() => {
    void getStorageStatus().then(setStatus);
  }, []);

  useEffect(() => {
    if (mounted) refresh();
  }, [mounted, refresh]);

  const request = useCallback(async () => {
    setRequesting(true);
    try {
      await requestPersistentStorage();
      refresh();
    } finally {
      setRequesting(false);
    }
  }, [refresh]);

  const persisted = status?.persisted ?? "unknown";
  const usage = status?.estimate?.usageBytes ?? null;
  const quota = status?.estimate?.quotaBytes ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Storage</CardTitle>
        <CardDescription>
          All FORME data — profiles, workouts, measurements, photos — lives in this
          browser&apos;s IndexedDB. Exercise images use a separate browser cache.
          FORME never deletes your records to free space.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">Protection</span>
          <span className="font-medium" aria-live="polite">
            {mounted ? PERSISTENCE_LABEL[persisted] : "Checking…"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">Data stored</span>
          <span className="font-medium tabular-nums">
            {mounted ? formatBytes(usage) : "—"}
            {mounted && quota !== null ? ` of ~${formatBytes(quota)} available` : ""}
          </span>
        </div>
        {mounted && persisted !== "granted" && status?.support.persistentStorage ? (
          <div>
            <Button size="sm" onClick={() => void request()} disabled={requesting}>
              <ShieldCheck aria-hidden="true" className="size-4" />
              {requesting ? "Requesting…" : "Enable persistent storage"}
            </Button>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Asks the browser to keep FORME data when storage runs low. This is a
              best-effort request — browsers can decline it (for example after little
              engagement), and it is never guaranteed. The app works the same either way.
            </p>
          </div>
        ) : null}
        {mounted && persisted === "denied" ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            If this device runs low on space the browser may evict non-persistent site
            data. Your reliable backup is the export file — create one regularly from
            the Data &amp; credits section on this page and keep a copy somewhere safe.
          </p>
        ) : null}
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <HardDrive aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          Categories: personal records (IndexedDB, never auto-deleted) and the exercise
          image cache (browser cache, re-downloadable) are tracked separately.
        </p>
      </CardContent>
    </Card>
  );
}
