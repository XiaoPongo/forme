import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { PhaseBadge, PlannedList } from "@/components/common/coming-soon-parts";

export interface ComingSoonProps {
  icon: LucideIcon;
  title: string;
  /** What this feature WILL do, described honestly (no fake data, no fake buttons). */
  what: string;
  /** Concrete capability list for the future phase. */
  planned: string[];
  /** Phase label, e.g. "Phase 2 — Workout engine". */
  phase: string;
  actionHref?: React.ComponentProps<typeof Link>["href"];
  actionLabel?: string;
}

/**
 * Empty state for routes whose modules are defined but not yet implemented.
 * Communicates "planned", not "broken" — and every button that appears here
 * actually works (navigates to a real route).
 */
export function ComingSoon({ icon, title, what, planned, phase, actionHref, actionLabel }: ComingSoonProps) {
  return (
    <EmptyState
      icon={icon}
      title={title}
      description={what}
      action={
        actionHref && actionLabel ? (
          <Button asChild variant="outline" size="sm">
            <Link href={actionHref}>{actionLabel}</Link>
          </Button>
        ) : undefined
      }
    >
      <PlannedList items={planned} />
      <PhaseBadge phase={phase} />
    </EmptyState>
  );
}
