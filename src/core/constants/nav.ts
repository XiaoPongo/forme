import type { LucideIcon } from "lucide-react";
import {
  Activity,
  ChartLine,
  Dumbbell,
  House,
  LibraryBig,
  Settings,
  UserRound,
} from "lucide-react";

export interface NavItem {
  href: "/" | "/workouts" | "/exercises" | "/progress" | "/activity" | "/profile" | "/settings";
  label: string;
  description: string;
  icon: LucideIcon;
  /** Included in the mobile bottom navigation (max 5 items). */
  primary: boolean;
}

/**
 * Primary navigation: Home, Workouts, Progress, Activity, Profile.
 * Exercises and Settings live in the desktop sidebar and are reachable from
 * Profile / Home on mobile.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/",
    label: "Home",
    description: "Overview and getting started",
    icon: House,
    primary: true,
  },
  {
    href: "/workouts",
    label: "Workouts",
    description: "Plans and training sessions",
    icon: Dumbbell,
    primary: true,
  },
  {
    href: "/progress",
    label: "Progress",
    description: "Weight, measurements and records",
    icon: ChartLine,
    primary: true,
  },
  {
    href: "/activity",
    label: "Activity",
    description: "Session history and recovery",
    icon: Activity,
    primary: true,
  },
  {
    href: "/profile",
    label: "Profile",
    description: "Your training profile",
    icon: UserRound,
    primary: true,
  },
  {
    href: "/exercises",
    label: "Exercises",
    description: "Exercise library",
    icon: LibraryBig,
    primary: false,
  },
  {
    href: "/settings",
    label: "Settings",
    description: "Preferences and data",
    icon: Settings,
    primary: false,
  },
] as const;

export const PRIMARY_NAV_ITEMS = NAV_ITEMS.filter((item) => item.primary);
export const SECONDARY_NAV_ITEMS = NAV_ITEMS;
