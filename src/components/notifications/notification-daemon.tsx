"use client";

import { useEffect } from "react";
import { runNotificationPass } from "@/modules/notifications/client";

/**
 * Invisible client component mounted once in the app shell. Evaluates local
 * reminder schedules every minute while the tab is open. No-ops entirely
 * when notifications are disabled, unsupported, or permission is denied —
 * the application remains fully usable in every case.
 */
export function NotificationDaemon() {
  useEffect(() => {
    // Initial pass after a short settle, then once per minute.
    const initial = window.setTimeout(() => void runNotificationPass(), 10_000);
    const interval = window.setInterval(() => void runNotificationPass(), 60_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, []);
  return null;
}
