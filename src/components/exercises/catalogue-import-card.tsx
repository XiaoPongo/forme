"use client";

import { useState } from "react";
import {
  CircleAlert,
  CheckCircle2,
  Download,
  LibraryBig,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  REPODB_ATTRIBUTION_LABEL,
  REPODB_ATTRIBUTION_URL,
  REPODB_SOURCE,
} from "@/core/constants/repdb";
import {
  runCatalogueImport,
  type CatalogueImportRun,
  type CatalogueStatus,
} from "@/modules/exercises";
import { getClientRepos } from "@/lib/repositories/client";

type ImportPhase = "idle" | "downloading" | "importing" | "error";

const IMPORT_HINT =
  "Downloads the catalogue once (~3 MB) and stores it in this browser. Needs a connection for the download only — everything afterwards is offline. You can refresh anytime; existing history is never touched.";

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(iso));
}

export interface CatalogueImportCardProps {
  status: CatalogueStatus;
  /** Called after a successful import/refresh with the fresh status. */
  onImported: (run: CatalogueImportRun) => void;
}

/**
 * The Phase 2 import workflow UI: a one-tap, user-initiated catalogue
 * download + atomic import. Renders the hero import card before the first
 * import and a compact status + refresh row afterwards.
 */
export function CatalogueImportCard({ status, onImported }: CatalogueImportCardProps) {
  const [phase, setPhase] = useState<ImportPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<CatalogueImportRun | null>(null);
  const importing = phase === "downloading" || phase === "importing";

  const startImport = async () => {
    setPhase("downloading");
    setError(null);
    try {
      // Let the stage label paint before the download blocks the main thread.
      await new Promise((resolve) => setTimeout(resolve, 30));
      const repos = await getClientRepos();
      const run = await runCatalogueImport(repos, undefined, setPhase);
      setLastRun(run);
      setPhase("idle");
      onImported(run);
    } catch (err) {
      setPhase("error");
      setError(
        err instanceof Error
          ? err.message
          : "The catalogue could not be downloaded or imported.",
      );
    }
  };

  const stageLabel =
    phase === "downloading"
      ? "Downloading catalogue…"
      : phase === "importing"
        ? "Validating & importing…"
        : null;

  // Post-import: compact status + refresh row.
  if (status.imported) {
    const fresh = lastRun?.result;
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CheckCircle2 aria-hidden="true" className="size-4 text-accent" />
            Catalogue imported
          </CardTitle>
          <CardDescription>
            {status.exerciseCount.toLocaleString("en")} exercises ·{" "}
            {status.mediaCount.toLocaleString("en")} images · RepDB schema v
            {status.meta?.schemaVersion ?? "?"} · imported{" "}
            {status.meta ? formatDate(status.meta.importedAt) : "—"}
            {status.deprecatedCount > 0
              ? ` · ${status.deprecatedCount} discontinued entries kept for history`
              : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {fresh ? (
            <p aria-live="polite" className="text-sm text-muted-foreground">
              Last refresh: created {fresh.created.toLocaleString("en")} · updated{" "}
              {fresh.updated.toLocaleString("en")} ·{" "}
              {fresh.mediaRemoved > 0
                ? `${fresh.mediaRemoved.toLocaleString("en")} obsolete media references removed`
                : "no obsolete media"}
              {fresh.deprecated > 0 ? ` · ${fresh.deprecated} newly discontinued` : ""}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" disabled={importing} onClick={() => void startImport()}>
              {importing ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <RefreshCw aria-hidden="true" className="size-4" />
              )}
              {stageLabel ?? "Refresh catalogue"}
            </Button>
            <span className="text-xs text-muted-foreground">
              Re-downloads the dataset and updates entries in place (upsert-only).
            </span>
          </div>
          {error ? (
            <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
              <CircleAlert aria-hidden="true" className="size-4" /> {error}
            </p>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  // Pre-import: hero card.
  return (
    <Card className="border-dashed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <LibraryBig aria-hidden="true" className="size-5 text-accent" />
          Import the exercise library
        </CardTitle>
        <CardDescription>{IMPORT_HINT}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button variant="accent" disabled={importing} onClick={() => void startImport()}>
          {importing ? (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Download aria-hidden="true" className="size-4" />
          )}
          {stageLabel ?? "Import exercise library"}
        </Button>
        {importing ? (
          <p aria-live="polite" className="text-sm text-muted-foreground">
            One-time download from{" "}
            <a
              href={REPODB_SOURCE.datasetHomepage}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-2 hover:underline"
            >
              {REPODB_SOURCE.displayName}
            </a>{" "}
            — keep this tab open.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {error} — check your connection and retry; nothing was half-imported (the import
              is atomic).
            </span>
          </p>
        ) : null}
        <p className="text-xs leading-relaxed text-muted-foreground">
          Data source:{" "}
          <a
            href={REPODB_ATTRIBUTION_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-accent underline-offset-2 hover:underline"
          >
            {REPODB_ATTRIBUTION_LABEL}
          </a>{" "}
          under the{" "}
          <a
            href={REPODB_SOURCE.license.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline-offset-2 hover:underline"
          >
            RepDB Free Tier License
          </a>{" "}
          — attribution required, no dataset redistribution, no generative-AI derivation of its
          images. The catalogue stays on this device.
        </p>
      </CardContent>
    </Card>
  );
}
