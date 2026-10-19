// An artist's rates are a free list the artist writes (docs/01): what for, how much, in which
// currency. Listeners never see them; bars see them only when the artist turns that on (docs/08).

export const rateKinds = ["thanks", "tips", "fixed", "from", "per_hour", "per_set"] as const;
export type RateKind = (typeof rateKinds)[number];

export type RateItem = {
  id: string;
  /** What the rate is for, in the artist's words: "Bar night", "Wedding". */
  label: string;
  kind: RateKind;
  /** Minor units of `currency`; only for the kinds that carry an amount. */
  amount?: number;
  currency?: string;
  note?: string;
};

export const MAX_RATE_ITEMS = 20;

export function isRateKind(value: string): value is RateKind {
  return (rateKinds as readonly string[]).includes(value);
}

/** "For a thank-you" and "for tips" carry no amount; every other kind needs one. */
export function rateNeedsAmount(kind: RateKind): boolean {
  return kind !== "thanks" && kind !== "tips";
}

/** Moves the item with `id` one place up or down; unknown ids and the ends leave the list as it is. */
export function moveItem<T extends { id: string }>(items: readonly T[], id: string, direction: "up" | "down"): T[] {
  const next = [...items];
  const from = next.findIndex((item) => item.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}
