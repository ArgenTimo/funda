import { defineMachine } from "./status-machine";

// Accept first, pay after (docs/05-payments.md): nothing asks for money before `accepted`.
export const songRequestStatuses = [
  "pending",
  "accepted",
  "declined",
  "paid_claimed",
  "paid_confirmed",
  "played",
  "not_played",
] as const;

export type SongRequestStatus = (typeof songRequestStatuses)[number];

export const songRequestMachine = defineMachine("song_request", songRequestStatuses, {
  pending: ["accepted", "declined"],
  accepted: ["paid_claimed", "not_played"],
  declined: [],
  paid_claimed: ["paid_confirmed"],
  paid_confirmed: ["played", "not_played"],
  played: [],
  not_played: [],
});

/** Statuses in which the listener is shown how to pay. */
export const songRequestAwaitsPayment = (status: SongRequestStatus) => status === "accepted";
