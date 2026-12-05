/** Planned-capability list, rendered under a ComingSoon empty state. */
export function PlannedList({ items }: { items: string[] }) {
  return (
    <ul className="mt-4 max-w-sm space-y-2 text-left text-sm text-muted-foreground">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Marks a route as scheduled for a named phase. */
export function PhaseBadge({ phase }: { phase: string }) {
  return (
    <span className="mt-5 inline-flex items-center rounded-sm border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
      {phase}
    </span>
  );
}
