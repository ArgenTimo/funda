import { defineMachine } from "./status-machine";

export const tipStatuses = ["claimed", "confirmed", "rejected"] as const;

export type TipStatus = (typeof tipStatuses)[number];

export const tipMachine = defineMachine("tip", tipStatuses, {
  claimed: ["confirmed", "rejected"],
  confirmed: [],
  rejected: [],
});
