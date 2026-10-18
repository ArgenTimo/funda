// A closed set of statuses and the moves allowed between them. Every status change in Funda goes
// through one of these tables (docs/03-data-model.md, "Status machines").

export type Transitions<S extends string> = { readonly [K in S]: readonly S[] };

export class IllegalTransitionError extends Error {
  constructor(
    readonly machine: string,
    readonly from: string,
    readonly to: string,
  ) {
    super(`${machine}: ${from} → ${to} is not allowed`);
    this.name = "IllegalTransitionError";
  }
}

export function defineMachine<const S extends string>(name: string, statuses: readonly S[], transitions: Transitions<S>) {
  return {
    name,
    statuses,
    transitions,
    canTransition(from: S, to: S): boolean {
      return transitions[from].includes(to);
    },
    /** Returns `to` when the move is allowed, throws otherwise. */
    transition(from: S, to: S): S {
      if (!transitions[from].includes(to)) throw new IllegalTransitionError(name, from, to);
      return to;
    },
    isFinal(status: S): boolean {
      return transitions[status].length === 0;
    },
  };
}
