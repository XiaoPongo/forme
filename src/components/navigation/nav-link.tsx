"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, type NavItem } from "@/core/constants/nav";
import { cn } from "@/lib/utils/cn";

function isActive(pathname: string, item: NavItem): boolean {
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** Shared nav link styling — active state uses the brand accent, a11y-checked. */
export function NavLink({ item, active, layout }: { item: NavItem; active: boolean; layout: "bottom" | "sidebar" }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-md text-sm font-medium transition-colors",
        layout === "bottom"
          ? "min-h-[3rem] flex-col justify-center gap-1 px-1 py-1 text-[11px] leading-tight"
          : "min-h-[2.75rem] px-3 py-2",
        active
          ? layout === "bottom"
            ? "text-accent"
            : "bg-accent-soft text-accent"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
    >
      <Icon className={cn("shrink-0", layout === "bottom" ? "size-5" : "size-4")} aria-hidden="true" />
      <span>{item.label}</span>
    </Link>
  );
}

/** Hook used by both navigations to derive the active item. */
export function useActiveNav(): (href: NavItem["href"]) => boolean {
  const pathname = usePathname();
  return (href) => {
    const item = NAV_ITEMS.find((nav) => nav.href === href);
    if (!item) return false;
    return isActive(pathname, item);
  };
}
