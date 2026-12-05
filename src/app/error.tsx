"use client";

import { useEffect } from "react";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface real failures during development; production logs stay clean.
    console.error("[app] unhandled route error", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span
        aria-hidden="true"
        className="mb-4 flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"
      >
        <CircleAlert className="size-6" />
      </span>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Something went wrong.</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
        An unexpected error interrupted this page. Your local data was not affected. Try again — if
        it persists, reload the app.
      </p>
      {error.digest ? (
        <p className="mt-2 text-xs tabular-nums text-muted-foreground">Error ref: {error.digest}</p>
      ) : null}
      <div className="mt-6">
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
