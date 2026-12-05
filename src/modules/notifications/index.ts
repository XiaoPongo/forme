import type { FormeModuleInfo } from "@/core/types/module";

export const MODULE_INFO: FormeModuleInfo = {
  id: "notifications",
  title: "Notifications",
  summary:
    "Local reminders only — explicit permission, independent toggles, quiet hours, no push server.",
  phase: 4,
  status: "active",
};

export * from "./schedule-core";
