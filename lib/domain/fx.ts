// Currency conversion for display and for the amounts stored with every money row (docs/05): rates
// are "units of a currency per 1 USD", kept with 8 decimals; the conversion is exact integer
// arithmetic and rounds once, at the end, half away from zero.
import { minorDigits, moneyLocale, type CurrencyCode } from "./currency";

const RATE_SCALE = 8;

/** The largest single tip or request, in USD minor units: far above a real one, low enough to stop a typo. */
export const MAX_TIP_USD = 200_000;

/** "1542.5" or 1542.5 → the rate scaled by 10^8 as an integer; null for anything else. */
export function scaledRate(rate: string | number): bigint | null {
  const text = typeof rate === "number" ? rate.toFixed(RATE_SCALE) : rate.trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const fraction = (match[2] ?? "").slice(0, RATE_SCALE).padEnd(RATE_SCALE, "0");
  const scaled = BigInt(match[1]!) * 10n ** BigInt(RATE_SCALE) + BigInt(fraction);
  return scaled > 0n ? scaled : null;
}

export type Rates = Partial<Record<CurrencyCode, bigint>>;

/**
 * Convert minor units of `from` into minor units of `to`. `rates` holds scaled units-per-USD; USD
 * itself is 1. Returns null when a rate is missing — the caller shows no equivalent rather than a
 * wrong one.
 */
export function convertMinor(amount: number, from: CurrencyCode, to: CurrencyCode, rates: Rates): number | null {
  if (!Number.isSafeInteger(amount) || amount < 0) return null;
  if (from === to) return amount;
  const one = 10n ** BigInt(RATE_SCALE);
  const rateFrom = from === "USD" ? one : rates[from];
  const rateTo = to === "USD" ? one : rates[to];
  if (!rateFrom || !rateTo) return null;
  const numerator = BigInt(amount) * rateTo * 10n ** BigInt(minorDigits(to));
  const denominator = rateFrom * 10n ** BigInt(minorDigits(from));
  // Half away from zero for a non-negative amount.
  return Number((2n * numerator + denominator) / (2n * denominator));
}

/** An approximate amount for "≈" lines: whole units, the locale's own grouping ("≈ $ 4.628"). */
export function formatApprox(minor: number, currency: CurrencyCode, locale: string): string {
  const major = minor / 10 ** minorDigits(currency);
  return new Intl.NumberFormat(moneyLocale(locale), { style: "currency", currency, maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(Math.round(major));
}

/**
 * A dollar preset in another currency, rounded the way people tip there: pesos to whole hundreds,
 * everything else to whole units (never below one). Null without a rate.
 */
export function presetIn(usdMinor: number, currency: CurrencyCode, rates: Rates): number | null {
  const exact = convertMinor(usdMinor, "USD", currency, rates);
  if (exact === null || currency === "USD") return exact;
  const unit = 10 ** minorDigits(currency);
  const step = currency === "ARS" ? 100 * unit : unit;
  return Math.max(step, Math.round(exact / step) * step);
}
