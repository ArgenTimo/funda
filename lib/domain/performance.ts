import { defineMachine } from "./status-machine";

export const performanceStatuses = ["scheduled", "live", "ended", "cancelled"] as const;

export type PerformanceStatus = (typeof performanceStatuses)[number];

export const performanceMachine = defineMachine("performance", performanceStatuses, {
  scheduled: ["live", "cancelled"],
  live: ["ended"],
  ended: [],
  cancelled: [],
});
