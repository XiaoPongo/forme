"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useMounted } from "@/hooks/use-mounted";
import { cn } from "@/lib/utils/cn";
import { useTheme } from "@/components/providers/theme-provider";
import type { ThemePreference } from "@/core/domain/theme";

const OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

/**
 * Light / Dark / System segmented control. Uses the theme context (which
 * persists to localStorage via the preferences store). Rendered only after
 * mount so the SSR markup matches (the server cannot know the stored value).
 */
export function ThemeToggle({ className }: { className?: string }) {
  const mounted = useMounted();
  const { preference, setPreference } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={cn("grid grid-cols-3 gap-1 rounded-md border border-border p-1", className)}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const selected = mounted && preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            title={label}
            onClick={() => setPreference(value)}
            className={cn(
              "flex min-h-9 items-center justify-center rounded-sm transition-colors cursor-pointer",
              selected ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-secondary",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
