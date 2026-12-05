"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/common/page-header";
import { ExerciseProgress } from "@/components/progress/exercise-progress";
import { StrengthOverview } from "@/components/progress/strength-overview";
import { CardioAnalytics } from "@/components/progress/cardio-analytics";
import { BodyAnalytics } from "@/components/progress/body-analytics";
import { ConsistencyView } from "@/components/progress/consistency-view";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "strength", label: "Strength" },
  { id: "cardio", label: "Cardio" },
  { id: "body", label: "Body" },
  { id: "consistency", label: "Consistency" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/**
 * Progress hub (Phase 4, Stage 2): tabbed analytics over the user's own
 * records. The tab id is reflected in the URL (?tab=) so views are
 * linkable; the initial tab is read once after mount.
 */
export function ProgressHub() {
  // Next-idiomatic initial tab from the URL (?tab=) — no effect-time
  // setState, so no cascading render.
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get("tab");
  const initial = TABS.some((t) => t.id === fromUrl) ? (fromUrl as TabId) : "strength";
  const [tab, setTab] = useState<TabId>(initial);

  const select = (id: TabId) => {
    setTab(id);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url.toString());
  };

  return (
    <div className="space-y-6 pb-16">
      <PageHeader title="Progress" description="Trends computed from your own logged data — nothing estimated, nothing invented." />
      <div role="tablist" aria-label="Progress areas" className="flex gap-1 rounded-lg bg-muted p-1 text-sm">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => select(t.id)}
            className={cn(
              "flex-1 rounded-md px-3 py-2 font-medium transition-colors min-h-[44px]",
              tab === t.id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "strength" ? (
        <div className="space-y-6">
          <StrengthOverview />
          <ExerciseProgress />
        </div>
      ) : null}
      {tab === "cardio" ? <CardioAnalytics /> : null}
      {tab === "body" ? <BodyAnalytics /> : null}
      {tab === "consistency" ? <ConsistencyView /> : null}
    </div>
  );
}
