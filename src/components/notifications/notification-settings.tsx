"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import {
  DEFAULT_NOTIFICATION_CONFIG,
  loadNotificationState,
  notificationSupport,
  requestNotificationPermission,
} from "@/modules/notifications/client";
import { getClientRepos } from "@/lib/repositories/client";
import type { NotificationConfig } from "@/core/types/settings";

type Support = ReturnType<typeof notificationSupport>;

/**
 * Reminder settings (Phase 4, Stage 5) — local notifications only. The app
 * has no push server: reminders fire while a FORME tab is open. Permission
 * is requested explicitly; denied/unsupported states degrade to clear copy
 * and the app remains fully usable.
 */
export function NotificationSettings() {
  const mounted = useMounted();
  const [config, setConfig] = useState<NotificationConfig>(DEFAULT_NOTIFICATION_CONFIG);
  const [support, setSupport] = useState<Support>("unavailable");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!mounted) return;
    void (async () => {
      try {
        const { config: stored } = await loadNotificationState();
        setConfig(stored);
        setSupport(notificationSupport());
      } catch (err) {
        console.error("[forme] notification settings load failed:", err);
      }
    })();
  }, [mounted]);

  const save = async (next: NotificationConfig) => {
    setSaving(true);
    setConfig(next);
    try {
      const repos = await getClientRepos();
      await repos.settings.set("notifications.config", next);
    } catch (err) {
      console.error("[forme] notification config save failed:", err);
    } finally {
      setSaving(false);
    }
  };

  const enable = async () => {
    const result = await requestNotificationPermission();
    setSupport(notificationSupport());
    if (result === "granted") {
      await save({ ...config, enabled: true });
    }
  };

  if (!mounted) return null;

  const timeInput = (
    id: string,
    value: string,
    onChange: (v: string) => void,
    label: string,
  ) => (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <input
        id={id}
        type="time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
      />
    </div>
  );

  const toggleRow = (
    id: string,
    checked: boolean,
    onChange: (v: boolean) => void,
    label: string,
    hint: string,
  ) => (
    <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      <button
        id={id}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors after:absolute after:-inset-2.5 after:content-[''] ${
          checked ? "bg-primary border-primary" : "bg-muted border-border"
        }`}
      >
        <span className="sr-only">{checked ? "On" : "Off"}</span>
        <span
          className={`block size-5 rounded-full bg-background shadow transition-transform ${
            checked ? "translate-x-5" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Reminders</CardTitle>
        <CardDescription>
          Local notifications only — they fire while a FORME tab is open. No push server, no
          account, nothing leaves this device. The app stays fully usable if you keep reminders
          off or deny permission.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {support === "unavailable" ? (
          <p className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-sm text-muted-foreground">
            <BellOff aria-hidden="true" className="size-4 shrink-0" />
            This browser does not support notifications. Everything else in FORME works normally.
          </p>
        ) : null}
        {support === "denied" ? (
          <p className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-sm text-muted-foreground">
            <BellOff aria-hidden="true" className="size-4 shrink-0" />
            Notification permission was denied in your browser settings. FORME works fully
            without it; you can re-enable notifications in the browser&apos;s site settings.
          </p>
        ) : null}
        {support === "supported" ? (
          <Button onClick={() => void enable()} disabled={saving}>
            <Bell aria-hidden="true" className="size-4" /> Enable reminders
          </Button>
        ) : null}

        {support === "granted" ? (
          <div className="space-y-3" aria-busy={saving}>
            {toggleRow(
              "notif-workout",
              config.workoutReminder.enabled && config.enabled,
              (v) => void save({ ...config, enabled: config.enabled || v, workoutReminder: { ...config.workoutReminder, enabled: v } }),
              "Training reminder",
              "On your preferred training days, at the time below. Skipped when you already trained that day.",
            )}
            {timeInput("notif-workout-time", config.workoutReminder.time, (v) => void save({ ...config, workoutReminder: { ...config.workoutReminder, time: v } }), "Training reminder time")}
            {toggleRow(
              "notif-recovery",
              config.recoveryReminder.enabled && config.enabled,
              (v) => void save({ ...config, enabled: config.enabled || v, recoveryReminder: { ...config.recoveryReminder, enabled: v } }),
              "Recovery check-in",
              "A daily nudge if you have not logged a check-in yet.",
            )}
            {timeInput("notif-recovery-time", config.recoveryReminder.time, (v) => void save({ ...config, recoveryReminder: { ...config.recoveryReminder, time: v } }), "Check-in time")}
            {toggleRow(
              "notif-hydration",
              config.hydrationReminder.enabled && config.enabled,
              (v) => void save({ ...config, enabled: config.enabled || v, hydrationReminder: { ...config.hydrationReminder, enabled: v } }),
              "Hydration reminders",
              "Occasional nudges during your waking window — they stop for the day once your target is met.",
            )}
            {toggleRow(
              "notif-quiet",
              config.quietHours.enabled,
              (v) => void save({ ...config, quietHours: { ...config.quietHours, enabled: v } }),
              "Quiet hours",
              "Reminders due during quiet hours shift to the end of the window instead of interrupting you.",
            )}
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {saving ? "Saving…" : "Changes are saved on this device immediately."}
            </p>
          </div>
        ) : null}

        <p className="text-xs text-muted-foreground">
          Platform note: browsers cannot schedule notifications while the app is closed — that
          requires a push server, which FORME deliberately does not use. Keep the tab open on
          training days to receive reminders.
        </p>
      </CardContent>
    </Card>
  );
}
