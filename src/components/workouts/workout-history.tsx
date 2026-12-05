"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, CircleAlert, List } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState } from "@/components/common/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import { getClientRepos } from "@/lib/repositories/client";
import type { WorkoutSessionRecord } from "@/core/types/workout";
import { cn } from "@/lib/utils/cn";

/**
 * Workout history (Phase 3): calendar + list views. Completed sessions are
 * preserved; details live at /workouts/history/[sessionId]. Corrections happen
 * through an explicit edit workflow — records are never silently altered.
 */

type LoadState = "loading" | "ready" | "unavailable";
type ViewMode = "list" | "calendar";

export function WorkoutHistory() {
  const mounted = useMounted();
  const [state, setState] = useState<LoadState>("loading");
  const [sessions, setSessions] = useState<WorkoutSessionRecord[]>([]);
  const [view, setView] = useState<ViewMode>("list");
  /** Calendar month anchor (YYYY-MM-01). */
  const [monthAnchor, setMonthAnchor] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  });

  const load = useCallback(async () => {
    const repos = await getClientRepos();
    const profileId = await repos.settings.getCurrentProfileId();
    if (!profileId) {
      setState("ready");
      return;
    }
    const rows = await repos.workouts.listSessions(profileId, { status: "completed", limit: 100 });
    setSessions(rows);
    setState("ready");
  }, []);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        await load();
      } catch (err) {
        console.error("[forme] load failed:", err);
        setState("unavailable");
      }
    })();
  }, [mounted, load]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, WorkoutSessionRecord[]>();
    for (const s of sessions) {
      const list = map.get(s.localDate) ?? [];
      list.push(s);
      map.set(s.localDate, list);
    }
    return map;
  }, [sessions]);

  const calendarGrid = useMemo(() => {
    const [year, month] = monthAnchor.split("-").map(Number);
    const first = new Date(year!, month! - 1, 1);
    const daysInMonth = new Date(year!, month!, 0).getDate();
    const leading = first.getDay();
    const cells: Array<{ date: string | null; day: number | null }> = [];
    for (let i = 0; i < leading; i++) cells.push({ date: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        date: `${year!}-${String(month!).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        day: d,
      });
    }
    return cells;
  }, [monthAnchor]);

  const monthLabel = useMemo(() => {
    const [year, month] = monthAnchor.split("-").map(Number);
    return new Date(year!, month! - 1, 1).toLocaleDateString("en", { month: "long", year: "numeric" });
  }, [monthAnchor]);

  const shiftMonth = (delta: number) => {
    const [year, month] = monthAnchor.split("-").map(Number);
    const d = new Date(year!, month! - 1 + delta, 1);
    setMonthAnchor(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`);
  };

  if (!mounted || state === "loading") {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
        <div className="h-72 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (state === "unavailable") {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Storage unavailable"
        description="IndexedDB is unavailable, so your history cannot be loaded."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Training"
        title="History"
        description="Every completed session, preserved exactly as logged. Corrections use an explicit edit workflow — records are never silently altered."
      />

      <div className="flex gap-2">
        <Button variant={view === "list" ? "accent" : "outline"} size="sm" onClick={() => setView("list")} aria-pressed={view === "list"}>
          <List aria-hidden="true" className="size-4" /> List
        </Button>
        <Button variant={view === "calendar" ? "accent" : "outline"} size="sm" onClick={() => setView("calendar")} aria-pressed={view === "calendar"}>
          <CalendarDays aria-hidden="true" className="size-4" /> Calendar
        </Button>
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No completed sessions yet"
          description="Your finished workouts appear here with full set-by-set detail. Start one from the programme."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/workouts">Open programme</Link>
            </Button>
          }
        />
      ) : view === "list" ? (
        <div className="space-y-2">
          {sessions.map((s) => (
            <Link
              key={s.id}
              href={`/workouts/history/${s.id}`}
              className="block rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:bg-secondary"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{s.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(s.startedAt).toLocaleDateString("en", { dateStyle: "medium" })} ·{" "}
                    {s.endedAt
                      ? `${Math.max(1, Math.round((new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime()) / 60000))} min`
                      : "—"}
                  </p>
                </div>
                <Badge variant={s.status === "completed" ? "accent" : "outline"}>{s.status}</Badge>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="pt-4">
            <div className="mb-3 flex items-center justify-between">
              <Button variant="ghost" size="sm" onClick={() => shiftMonth(-1)} aria-label="Previous month">
                ←
              </Button>
              <p className="text-sm font-medium">{monthLabel}</p>
              <Button variant="ghost" size="sm" onClick={() => shiftMonth(1)} aria-label="Next month">
                →
              </Button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                <p key={i} className="py-1 text-[10px] font-medium uppercase text-muted-foreground">
                  {d}
                </p>
              ))}
              {calendarGrid.map((cell, i) => {
                const daySessions = cell.date ? sessionsByDate.get(cell.date) ?? [] : [];
                return (
                  <div key={i} className="py-0.5">
                    {cell.date ? (
                      <div
                        className={cn(
                          "mx-auto flex size-9 flex-col items-center justify-center rounded-md text-xs",
                          daySessions.length > 0
                            ? "bg-accent text-accent-foreground font-semibold"
                            : "text-muted-foreground",
                        )}
                        title={daySessions.map((s) => s.name).join(", ")}
                      >
                        {cell.day}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Training days are highlighted. Tap a session in the list view for full detail.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
