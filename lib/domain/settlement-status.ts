import { defineMachine } from "./status-machine";

// "Venue owes artist" ledger for via_venue shows (docs/05-payments.md).
export const settlementStatuses = ["open", "paid_out", "confirmed", "disputed"] as const;

export type SettlementStatus = (typeof settlementStatuses)[number];

export const settlementMachine = defineMachine("settlement", settlementStatuses, {
  open: ["paid_out", "disputed"],
  paid_out: ["confirmed", "disputed"],
  confirmed: [],
  disputed: ["paid_out", "confirmed"],
});
