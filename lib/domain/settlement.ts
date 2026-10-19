// What a venue owes an artist for a via_venue show (docs/05 "Venue payout mode and settlement"): the
// confirmed amounts that reached the venue's account, one total per currency they arrived in.

/** One confirmed amount in the show's ledger, in the receiving method's currency (minor units). */
export type LedgerEntry = { amountLocal: number; localCurrency: string };

export type SettlementTotal = { currency: string; total: number };

/**
 * Sum the entries per currency, exactly: integer minor units, never a float in between. Entries of 0
 * (a message, not money) add nothing and do not open a ledger of their own. Sorted by currency.
 */
export function settlementTotals(entries: readonly LedgerEntry[]): SettlementTotal[] {
  const totals = new Map<string, bigint>();
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.amountLocal) || entry.amountLocal < 0) throw new RangeError(`not an amount in minor units: ${entry.amountLocal}`);
    if (entry.amountLocal === 0) continue;
    totals.set(entry.localCurrency, (totals.get(entry.localCurrency) ?? 0n) + BigInt(entry.amountLocal));
  }
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, total]) => {
      if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`settlement total too large in ${currency}`);
      return { currency, total: Number(total) };
    });
}
