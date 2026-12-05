import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: ReactNode;
  /** Optional working action (e.g. a link button) rendered below the copy. */
  action?: ReactNode;
  /** Extra content rendered inside the state (lists, badges, links). */
  children?: ReactNode;
  className?: string;
}

/**
 * The one intentional "nothing here yet" pattern used across FORME.
 * Every not-yet-implemented route renders one of these — with an honest
 * explanation of what will arrive and when, never fake content.
 */
export function EmptyState({ icon: Icon, title, description, action, children, className }: EmptyStateProps) {
  return (
    <section
      aria-labelledby="empty-state-title"
      className={cn(
        "flex flex-col items-center rounded-lg border border-dashed border-border bg-card/50 px-6 py-14 text-center",
        className,
      )}
    >
      {Icon ? (
        <span
          aria-hidden="true"
          className="mb-4 flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent"
        >
          <Icon className="size-6" />
        </span>
      ) : null}
      <h2 id="empty-state-title" className="font-display text-xl font-semibold tracking-tight">
        {title}
      </h2>
      <div className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</div>
      {action ? <div className="mt-6">{action}</div> : null}
      {children}
    </section>
  );
}
