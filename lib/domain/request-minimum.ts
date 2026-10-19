// A song's request minimum (docs/05 "Paid song request"): set in USD by the artist, offered by the
// listener in the account's currency. One rule for the page and the server.
import { minorDigits, type CurrencyCode } from "./currency";
import { convertMinor, type Rates } from "./fx";

/** The minimum in `currency`, rounded up to a whole unit: nobody transfers centavos. */
export function requestMinimumIn(minUsd: number, currency: CurrencyCode, rates: Rates): number | null {
  const exact = convertMinor(minUsd, "USD", currency, rates);
  if (exact === null) return null;
  const unit = 10 ** minorDigits(currency);
  return Math.ceil(exact / unit) * unit;
}

/**
 * Whether an offer worth `amountUsd` meets the minimum. Up to 2 % short still counts: the page
 * converted with the rate it was loaded with, and the day's rate may have moved since.
 */
export function meetsMinimum(amountUsd: number, minUsd: number | null): boolean {
  if (!minUsd) return true;
  return amountUsd * 100 >= minUsd * 98;
}
