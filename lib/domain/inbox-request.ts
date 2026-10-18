import { defineMachine } from "./status-machine";

// Booking requests and private event requests share one lifecycle (docs/03-data-model.md).
export const inboxRequestStatuses = ["new", "accepted", "declined", "cancelled"] as const;

export type InboxRequestStatus = (typeof inboxRequestStatuses)[number];

export const inboxRequestMachine = defineMachine("inbox_request", inboxRequestStatuses, {
  new: ["accepted", "declined", "cancelled"],
  accepted: ["cancelled"],
  declined: [],
  cancelled: [],
});
