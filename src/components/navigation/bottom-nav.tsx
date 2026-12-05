"use client";

import { PRIMARY_NAV_ITEMS } from "@/core/constants/nav";
import { NavLink, useActiveNav } from "@/components/navigation/nav-link";

/**
 * Fixed bottom navigation (mobile only, < md). Touch targets ≥ 44px, sits over
 * the Android/iOS safe area, never overflows horizontally with 5 primary items.
 */
export function BottomNav() {
  const isActive = useActiveNav();

  return (
    <nav
      aria-label="Bottom navigation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:hidden"
    >
      <ul className="grid grid-cols-5">
        {PRIMARY_NAV_ITEMS.map((item) => (
          <li key={item.href}>
            <NavLink item={item} active={isActive(item.href)} layout="bottom" />
          </li>
        ))}
      </ul>
    </nav>
  );
}
