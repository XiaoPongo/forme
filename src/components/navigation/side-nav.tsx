"use client";

import Link from "next/link";
import { APP_NAME, APP_VERSION } from "@/core/constants/app";
import { SECONDARY_NAV_ITEMS } from "@/core/constants/nav";
import { NavLink, useActiveNav } from "@/components/navigation/nav-link";
import { ThemeToggle } from "@/components/navigation/theme-toggle";

/**
 * Desktop sidebar navigation (md and up). Shows every route and hosts the
 * theme control, keeping the bottom nav uncluttered on mobile.
 */
export function SideNav() {
  const isActive = useActiveNav();

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border bg-card/60 md:flex"
    >
      <div className="flex h-16 items-center border-b border-border px-5">
        <Link href="/" className="flex items-baseline gap-2" aria-label={`${APP_NAME} home`}>
          <span className="font-display text-xl font-bold tracking-tight">{APP_NAME}</span>
          <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
        </Link>
      </div>
      <ul className="flex-1 space-y-1 overflow-y-auto p-3">
        {SECONDARY_NAV_ITEMS.map((item) => (
          <li key={item.href}>
            <NavLink item={item} active={isActive(item.href)} layout="sidebar" />
          </li>
        ))}
      </ul>
      <div className="border-t border-border p-3">
        <ThemeToggle />
        <p className="mt-3 px-1 text-xs text-muted-foreground">
          {APP_NAME} v{APP_VERSION}
        </p>
      </div>
    </nav>
  );
}
