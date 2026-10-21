import { describe, expect, it } from "vitest";

import { inboxRequestMachine } from "./inbox-request";
import { performanceMachine } from "./performance";
import { settlementMachine } from "./settlement-status";
import { songRequestAwaitsPayment, songRequestMachine } from "./song-request";
import { IllegalTransitionError } from "./status-machine";
import { tipMachine } from "./tip";

// The allowed moves as docs/03-data-model.md states them, written out independently of the
// implementation's tables so that a change to either shows up here.
const documented = {
  song_request: [
    "pending>accepted",
    "pending>declined",
    "accepted>paid_claimed",
    "accepted>played",
    "paid_claimed>paid_confirmed",
    "paid_confirmed>played",
    "accepted>not_played",
    "paid_confirmed>not_played",
  ],
  tip: ["claimed>confirmed", "claimed>rejected"],
  settlement: [
    "open>paid_out",
    "paid_out>confirmed",
    "open>disputed",
    "paid_out>disputed",
    "disputed>paid_out",
    "disputed>confirmed",
  ],
  performance: ["scheduled>live", "live>ended", "scheduled>cancelled"],
  // Not in docs/03 beyond the status list; the moves are recorded in docs/08.
  inbox_request: ["new>accepted", "new>declined", "new>cancelled", "accepted>cancelled"],
} as const;

const machines = [songRequestMachine, tipMachine, settlementMachine, performanceMachine, inboxRequestMachine];

describe.each(machines)("$name", (machine) => {
  const allowed = new Set<string>(documented[machine.name as keyof typeof documented]);
  const statuses = machine.statuses as readonly string[];
  const pairs = statuses.flatMap((from) => statuses.map((to) => [from, to] as const));

  it.each(pairs)("%s → %s follows the documented table", (from, to) => {
    const move = () => (machine.transition as (a: string, b: string) => string)(from, to);
    if (allowed.has(`${from}>${to}`)) {
      expect(move()).toBe(to);
    } else {
      expect(move).toThrow(IllegalTransitionError);
    }
  });

  it("documents only known statuses", () => {
    for (const edge of allowed) for (const status of edge.split(">")) expect(statuses).toContain(status);
  });

  it("has no move from a status to itself", () => {
    for (const status of statuses) expect((machine.canTransition as (a: string, b: string) => boolean)(status, status)).toBe(false);
  });
});

describe("song request", () => {
  it("runs from pending to played with payment only after acceptance", () => {
    const path = ["pending", "accepted", "paid_claimed", "paid_confirmed", "played"] as const;
    for (let i = 1; i < path.length; i++) expect(songRequestMachine.transition(path[i - 1]!, path[i]!)).toBe(path[i]);
    expect(songRequestMachine.isFinal("played")).toBe(true);
  });

  it("asks for money only once accepted, never when pending or declined", () => {
    expect(songRequestAwaitsPayment("accepted")).toBe(true);
    for (const status of ["pending", "declined", "paid_claimed", "paid_confirmed", "played", "not_played"] as const) {
      expect(songRequestAwaitsPayment(status)).toBe(false);
    }
  });

  it("a declined request is final", () => {
    expect(songRequestMachine.isFinal("declined")).toBe(true);
  });
});
