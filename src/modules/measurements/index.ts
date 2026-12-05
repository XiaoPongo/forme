import type { FormeModuleInfo } from "@/core/types/module";

export const MODULE_INFO: FormeModuleInfo = {
  id: "measurements",
  title: "Measurements",
  summary:
    "Body weight, circumferences, body-fat entries and progress photos — stored locally as blobs.",
  phase: 3,
  status: "active",
};

export { MeasurementRepository } from "@/lib/repositories/measurement.repo";
