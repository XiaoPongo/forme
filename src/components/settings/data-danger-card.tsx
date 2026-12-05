"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DB_NAME } from "@/core/constants/db";

/**
 * Destructive-data controls (Phase 4, Stage 6). Deliberately difficult to
 * trigger accidentally: each action explains exactly what is deleted and
 * what is preserved BEFORE the confirmation, and clearing everything
 * requires typing DELETE. All actions are local-only.
 */
export function DataDangerCard() {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const clearImageCache = async () => {
    setBusy("cache");
    setError(null);
    setInfo(null);
    try {
      // The media manager deletes ONLY entries of the exercise-image cache
      // (forme-media-v1) and the matching localCacheKey flags — never the
      // precache/pages caches (offline shell stays intact) and never any
      // personal record. "Available offline" indicators stay truthful.
      const { createFormeRepositories } = await import("@/lib/repositories");
      const { getDb } = await import("@/lib/db/dexie");
      const { removeAllMediaCache } = await import("@/lib/cache/media-manager");
      const removed = await removeAllMediaCache(createFormeRepositories(getDb()));
      setInfo(
        removed > 0
          ? `Removed ${removed} cached image${removed === 1 ? "" : "s"}. They re-download as you browse the library online.`
          : "No cached images to remove.",
      );
      setConfirming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear the image cache.");
    } finally {
      setBusy(null);
    }
  };

  const clearEverything = async () => {
    setBusy("all");
    setError(null);
    try {
      // Close the live Dexie connection first — an open connection would block
      // deleteDatabase (or outlive it), silently leaving the data in place.
      try {
        const { getDb } = await import("@/lib/db/dexie");
        getDb().close();
      } catch {
        // Database never opened in this tab — nothing to close.
      }
      await new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase(DB_NAME);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve(); // reload regardless; the page re-onboards
        request.onblocked = () => resolve(); // another open tab — proceed anyway
      });
      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      // Versioned localStorage keys (theme, wizard position) belong to the
      // same "everything" contract as the database.
      localStorage.clear();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reset must reload the document
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear data.");
      setBusy(null);
    }
  };

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-base">Danger zone</CardTitle>
        <CardDescription>
          Destructive actions, deliberately hard to trigger. Data never leaves this device.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="rounded-lg border p-3">
          <p className="font-medium">Clear exercise image cache</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Deletes downloaded exercise images only. Personal records, workouts and settings are
            preserved. Images re-download from the catalogue when you browse the library online.
          </p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void clearImageCache()} disabled={busy !== null}>
            <Trash2 aria-hidden="true" className="size-4" />
            {busy === "cache" ? "Clearing…" : "Clear image cache"}
          </Button>
        </div>

        <div className="rounded-lg border border-destructive/40 p-3">
          <p className="font-medium">Delete all FORME data</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Permanently deletes EVERYTHING stored on this device: your profile, training
            preferences, programme versions, completed sessions, personal records, body
            measurements, progress photos and all settings. There is no undo — export your data
            first if you might want it back. The exercise catalogue can be re-imported.
          </p>
          {!confirming ? (
            <Button variant="outline" size="sm" className="mt-2" onClick={() => setConfirming(true)} disabled={busy !== null}>
              <Trash2 aria-hidden="true" className="size-4" /> Delete all data…
            </Button>
          ) : (
            <div className="mt-2 space-y-2">
              <label htmlFor="confirm-delete" className="block text-xs font-medium">
                Type DELETE to confirm (this cannot be undone)
              </label>
              <input
                id="confirm-delete"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                className="w-40 rounded-md border border-destructive/50 bg-background px-2 py-1.5 text-sm"
              />
              <div className="flex gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={typed !== "DELETE" || busy !== null}
                  onClick={() => void clearEverything()}
                >
                  {busy === "all" ? "Deleting…" : "Delete everything"}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setConfirming(false); setTyped(""); }}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>

        {info ? (
          <p role="status" className="text-sm text-muted-foreground">
            {info}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
