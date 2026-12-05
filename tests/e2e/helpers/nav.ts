/** Shared navigation metadata for e2e tests (mirrors core/constants/nav). */
export const NAV_ITEMS = [
  { href: "/", label: "Home", primary: true },
  { href: "/workouts", label: "Workouts", primary: true },
  { href: "/progress", label: "Progress", primary: true },
  { href: "/activity", label: "Activity", primary: true },
  { href: "/profile", label: "Profile", primary: true },
  { href: "/exercises", label: "Exercises", primary: false },
  { href: "/settings", label: "Settings", primary: false },
] as const;
