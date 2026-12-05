"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/common/empty-state";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { BodyFatEntryRecord, BodyMeasurementRecord, WeightEntryRecord } from "@/core/types/measurement";
import type { ProgressPhotoRecord } from "@/core/types/measurement";

type LoadState = "loading" | "ready" | "unavailable";

function shortDate(localDate: string): string {
  const [, m, d] = localDate.split("-");
  return `${m}/${d}`;
}

function trendLine(
  rows: Array<{ localDate: string }>,
  valueKey: string,
): Array<{ date: string; value: number }> {
  return [...rows]
    .sort((a, b) => a.localDate.localeCompare(b.localDate))
    .slice(-14)
    .map((r) => ({ date: shortDate(r.localDate), value: Number(r[valueKey as keyof typeof r]) }));
}

/**
 * Body analytics (Stage 2.3): weight, waist, body-fat trends and the photo
 * timeline — only entries the user actually entered. Missing measurements
 * are never estimated; comparisons are simply first vs latest within range.
 */
export function BodyAnalytics() {
  const mounted = useMounted();
  const [state, setLoadState] = useState<LoadState>("loading");
  const [weights, setWeights] = useState<WeightEntryRecord[]>([]);
  const [waists, setWaists] = useState<BodyMeasurementRecord[]>([]);
  const [bodyFat, setBodyFat] = useState<BodyFatEntryRecord[]>([]);
  const [photos, setPhotos] = useState<Array<{ id: string; url: string; localDate: string }>>([]);

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setLoadState("ready");
      return;
    }
    const [w, m, bf, photoRows] = await Promise.all([
      repos.measurements.listWeightEntries(profileId, { limit: 60 }),
      repos.measurements.listBodyMeasurements(profileId),
      repos.measurements.listBodyFatEntries(profileId),
      repos.wellbeing.listProgressPhotos(profileId, 60),
    ]);
    setWeights(w);
    setWaists(m.filter((r) => r.site === "waist"));
    setBodyFat(bf);
    setPhotos(
      photoRows.map((p: ProgressPhotoRecord) => ({
        id: p.id,
        url: URL.createObjectURL(p.blob),
        localDate: p.localDate,
      })),
    );
    setLoadState("ready");
  }, []);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (err) {
        console.error("[forme] body analytics load failed:", err);
        setLoadState("unavailable");
      }
    })();
  }, [mounted, load]);

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading body analytics">
        <div className="h-40 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }
  if (state === "unavailable") {
    return (
      <EmptyState title="Storage unavailable" description="Body analytics could not load from local storage." />
    );
  }
  if (weights.length === 0 && waists.length === 0 && bodyFat.length === 0 && photos.length === 0) {
    return (
      <EmptyState
        title="No body measurements yet"
        description="Log weight, waist or body-fat on the Activity page. Only entries you actually record are shown — nothing is estimated."
      />
    );
  }

  const weightData = trendLine(weights, "weightKg");
  const waistData = trendLine(waists, "valueCm");
  const bfData = trendLine(bodyFat, "bodyFatPercent");
  const firstWeight = [...weights].sort((a, b) => a.localDate.localeCompare(b.localDate))[0];

  return (
    <div className="space-y-4">
      {weightData.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Body weight</CardTitle>
            <CardDescription>
              {weights.length} logged {weights.length === 1 ? "entry" : "entries"} — each point is
              one measurement you recorded.{" "}
              {weights.length > 1 && firstWeight
                ? `First logged ${firstWeight.weightKg.toFixed(1)} kg · latest ${weights[0]!.weightKg.toFixed(1)} kg.`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-40" role="img" aria-label={`Body weight trend: ${weightData.map((d) => `${d.date}: ${d.value} kilograms`).join(", ")}`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={weightData} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis domain={["auto", "auto"]} fontSize={11} tickLine={false} axisLine={false} width={44} />
                  <Tooltip formatter={(v) => [`${Number(v)} kg`, "Weight"] as [string, string]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                  <Line type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {waistData.length > 0 || bfData.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Circumference &amp; body fat</CardTitle>
            <CardDescription>
              Waist circumference (cm) and body-fat percentage where you provided them. Methods
              vary — compare trends, not single readings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {waistData.length > 0 ? (
              <div>
                <p className="mb-1 text-sm font-medium">Waist (cm)</p>
                <div className="h-36" role="img" aria-label={`Waist trend: ${waistData.map((d) => `${d.date}: ${d.value} centimetres`).join(", ")}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={waistData} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis domain={["auto", "auto"]} fontSize={11} tickLine={false} axisLine={false} width={44} />
                      <Tooltip formatter={(v) => [`${Number(v)} cm`, "Waist"] as [string, string]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                      <Line type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : null}
            {bfData.length > 0 ? (
              <div>
                <p className="mb-1 text-sm font-medium">Body fat (%)</p>
                <p className="mb-2 text-xs text-muted-foreground">{bodyFat.length} entries recorded.</p>
                <div className="h-36" role="img" aria-label={`Body fat trend: ${bfData.map((d) => `${d.date}: ${d.value} percent`).join(", ")}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={bfData} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis domain={["auto", "auto"]} fontSize={11} tickLine={false} axisLine={false} width={44} />
                      <Tooltip formatter={(v) => [`${Number(v)}%`, "Body fat"] as [string, string]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                      <Line type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {photos.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Photo timeline</CardTitle>
            <CardDescription>
              Progress photos stay on this device (stored locally, included in exports only when
              you opt in). Oldest first.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex gap-3 overflow-x-auto pb-2">
              {[...photos]
                .sort((a, b) => a.localDate.localeCompare(b.localDate))
                .map((p) => (
                  <li key={p.id} className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element -- blob URL from local IndexedDB */}
                    <img
                      src={p.url}
                      alt={`Progress photo from ${p.localDate}`}
                      className="h-36 w-28 rounded-lg border object-cover"
                    />
                    <p className="mt-1 text-center text-xs text-muted-foreground">{p.localDate}</p>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
