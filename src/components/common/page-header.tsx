export interface PageHeaderProps {
  /** Small overline above the title, e.g. the section name. */
  eyebrow?: string;
  title: string;
  description?: string;
  /** Right-aligned slot (actions). */
  trailing?: React.ReactNode;
  /** Heading level. Level 1 for the ONE page header; level 2 for a header
   *  nested inside a hub that already owns the page h1 (e.g. progress tabs). */
  headingLevel?: 1 | 2;
}

/** Shared editorial page header: eyebrow, display-serif title, muted description. */
export function PageHeader({ eyebrow, title, description, trailing, headingLevel = 1 }: PageHeaderProps) {
  const Heading = (headingLevel === 1 ? "h1" : "h2") as "h1" | "h2";
  return (
    <header className="mb-8">
      {eyebrow ? (
        <p className="mb-1 text-xs font-medium uppercase tracking-widest text-accent">{eyebrow}</p>
      ) : null}
      <div className="flex items-start justify-between gap-4">
        <Heading className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{title}</Heading>
        {trailing ? <div className="shrink-0 pt-1">{trailing}</div> : null}
      </div>
      {description ? (
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
    </header>
  );
}
