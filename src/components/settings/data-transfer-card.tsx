"use client";

import { useCallback, useRef, useState } from "react";
import { Download, FileCheck2, Loader2, ShieldCheck, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import {
  applyImport,
  downloadExport,
  previewImport,
  type ImportPreview,
} from "@/lib/transfer/export-import";

/**
 * Settings → Data: export & import of USER data.
 * Export excludes progress photos by default (opt-in checkbox). Import shows a
 * preview with conflict counts and requires explicit consent for overwrites.
 */

export function DataTransferCard() {
  const mounted = useMounted();
  const fileRef = useRef<HTMLInputElement>(null);
  const [includePhotos, setIncludePhotos] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exported, setExported] = useState(false);

  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importing, setImporting] = useState(false);
  const [overwriteConflicts, setOverwriteConflicts] = useState(false);
  const [importIncludePhotos, setImportIncludePhotos] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [rawFile, setRawFile] = useState<string | null>(null);

  const doExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const { getDb } = await import("@/lib/db/dexie");
      const { exportUserData } = await import("@/lib/transfer/export-import");
      const result = await exportUserData(getDb(), { includePhotos });
      downloadExport(result.envelope);
      setExported(true);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  const onFile = useCallback(async (file: File) => {
    setImportError(null);
    setImportResult(null);
    try {
      const text = await file.text();
      setRawFile(text);
      const { getDb } = await import("@/lib/db/dexie");
      const previewResult = await previewImport(text, getDb());
      setPreview(previewResult);
    } catch (error) {
      setPreview(null);
      setImportError(error instanceof Error ? error.message : "Could not read the file.");
    }
  }, []);

  const runImport = async () => {
    if (!preview || !rawFile) return;
    setImporting(true);
    setImportError(null);
    try {
      const result = await applyImport(preview, {
        overwriteConflicts,
        includePhotos: importIncludePhotos,
      });
      const parts: string[] = [];
      for (const [table, count] of Object.entries(result.imported)) {
        if (count > 0) parts.push(`${table}: ${count}`);
      }
      const skipped = Object.entries(result.skippedConflicts).reduce((s, [, n]) => s + n, 0);
      setImportResult(
        `Imported ${parts.join(", ") || "nothing"}` +
          (skipped > 0 ? ` · ${skipped} conflicting record(s) skipped` : "") +
          (result.skippedInvalid > 0 ? ` · ${result.skippedInvalid} invalid record(s) skipped` : "") +
          ` · ${result.photosImported} photo(s)`,
      );
      setPreview(null);
      setRawFile(null);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  if (!mounted) {
    return (
      <Card aria-busy="true">
        <CardContent className="pt-5">
          <div className="h-24 animate-pulse rounded-lg bg-muted" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck aria-hidden="true" className="size-5 text-accent" />
          Export & import
        </CardTitle>
        <CardDescription>
          Your user data as one validated JSON file. The exercise catalogue is never exported
          (it is third-party data, imported separately). Progress photos are excluded by default.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Export */}
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includePhotos}
              onChange={(e) => setIncludePhotos(e.target.checked)}
              className="size-4"
            />
            Include progress photos (blobs are serialized — larger file)
          </label>
          <Button onClick={() => void doExport()} disabled={exporting}>
            {exporting ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Download aria-hidden="true" className="size-4" />}
            Export my data
          </Button>
          {exported ? <Badge variant="accent">Download started</Badge> : null}
          {exportError ? <p role="alert" className="text-sm text-destructive">{exportError}</p> : null}
        </div>

        {/* Import */}
        <div className="space-y-3 border-t border-border pt-4">
          <p className="text-sm font-medium">Import</p>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-4 py-2 text-sm hover:bg-secondary">
            <Upload aria-hidden="true" className="size-4" />
            Choose export file
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onFile(file);
              }}
            />
          </label>

          {preview ? (
            <div className="space-y-3 rounded-md border border-border bg-secondary/40 p-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                <FileCheck2 aria-hidden="true" className="size-4 text-accent" /> Preview
              </p>
              <div className="grid grid-cols-2 gap-1 text-xs text-muted-foreground sm:grid-cols-3">
                {Object.entries(preview.counts)
                  .filter(([, n]) => n > 0)
                  .map(([table, n]) => (
                    <span key={table}>
                      {table}: {n}
                      {(preview.conflicts[table] ?? 0) > 0 ? ` (${preview.conflicts[table] ?? 0} exist)` : ""}
                    </span>
                  ))}
                {preview.photoCount > 0 ? <span>progressPhotos: {preview.photoCount}</span> : null}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={overwriteConflicts}
                  onChange={(e) => setOverwriteConflicts(e.target.checked)}
                  className="size-4"
                />
                Overwrite conflicting records ({Object.values(preview.conflicts).reduce((a, b) => a + b, 0)} found) — otherwise they are skipped
              </label>
              {preview.photoCount > 0 ? (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={importIncludePhotos}
                    onChange={(e) => setImportIncludePhotos(e.target.checked)}
                    className="size-4"
                  />
                  Include {preview.photoCount} photo(s) from the file
                </label>
              ) : null}
              <div className="flex gap-2">
                <Button onClick={() => void runImport()} disabled={importing}>
                  {importing ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Upload aria-hidden="true" className="size-4" />}
                  Import
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setPreview(null);
                    setRawFile(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}

          {importResult ? <Badge variant="accent">{importResult}</Badge> : null}
          {importError ? <p role="alert" className="text-sm text-destructive">{importError}</p> : null}
        </div>
      </CardContent>
    </Card>
  );
}
