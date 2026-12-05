import type { FormeModuleInfo } from "@/core/types/module";

export const MODULE_INFO: FormeModuleInfo = {
  id: "profile",
  title: "Profile",
  summary:
    "Local profile lifecycle: creation during onboarding, current-profile resolution, unit preferences.",
  phase: 1,
  status: "active",
};

export { ProfileRepository } from "@/lib/repositories/profile.repo";
