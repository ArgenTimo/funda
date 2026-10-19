// Money is integer minor units of a currency (docs/03, money-and-status-machines skill). The number of
// minor digits comes from this table (ISO 4217), never assumed to be two.

const MINOR_DIGITS = {
  USD: 2,
  ARS: 2,
  EUR: 2,
  BRL: 2,
  CLP: 0,
  UYU: 2,
  PYG: 0,
  BOB: 2,
  PEN: 2,
  COP: 2,
  MXN: 2,
  GBP: 2,
  JPY: 0,
} as const;

export type CurrencyCode = keyof typeof MINOR_DIGITS;

export const currencies = Object.keys(MINOR_DIGITS) as CurrencyCode[];

export function isCurrency(value: string): value is CurrencyCode {
  return Object.hasOwn(MINOR_DIGITS, value);
}

export function minorDigits(currency: CurrencyCode): number {
  return MINOR_DIGITS[currency];
}

/** The largest amount a form accepts, in major units: far above any tip, rate or budget. */
export const MAX_MAJOR_AMOUNT = 1_000_000_000;

/**
 * Parse what a person typed ("3", "3.50", "3,50", "1.234,56", "1,234.56") into minor units.
 * Returns null for anything that is not a non-negative amount with at most the currency's digits.
 */
export function parseAmount(input: string, currency: CurrencyCode): number | null {
  const text = input.trim().replace(/\s/g, "");
  if (!/^\d[\d.,]*$/.test(text)) return null;

  const digits = minorDigits(currency);
  const lastSeparator = Math.max(text.lastIndexOf("."), text.lastIndexOf(","));
  let whole = text;
  let fraction = "";
  if (lastSeparator !== -1) {
    const tail = text.slice(lastSeparator + 1);
    // One kind of separator followed by exactly three digits is grouping ("1.500" pesos, "3.505"),
    // since no currency in the table has three decimals.
    const isGrouping = tail.length === 3 && new Set(text.replace(/\d/g, "")).size === 1 && !text.startsWith("0");
    if (!isGrouping) {
      whole = text.slice(0, lastSeparator);
      fraction = tail;
      // The decimal mark appears once.
      if (whole.includes(text[lastSeparator]!)) return null;
    }
  }
  if (fraction.length > digits || !/^\d*$/.test(fraction)) return null;
  // Grouping, when present, is 1-3 digits then groups of exactly three.
  const groups = whole.split(/[.,]/);
  if (groups.length > 1 && !(/^\d{1,3}$/.test(groups[0]!) && groups.slice(1).every((g) => /^\d{3}$/.test(g)))) return null;
  whole = groups.join("");
  if (whole === "") return null;

  const major = Number(whole);
  if (!Number.isSafeInteger(major) || major > MAX_MAJOR_AMOUNT) return null;
  return major * 10 ** digits + Number(fraction.padEnd(digits, "0") || "0");
}

/** Minor units → the string a form shows back, written the way `locale` writes numbers ("1.500,00"). */
export function toLocaleInputValue(minor: number, currency: CurrencyCode, locale: string): string {
  const digits = minorDigits(currency);
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 10 ** digits);
}

/** Minor units → a plain "3.50", without grouping or symbol. */
export function toInputValue(minor: number, currency: CurrencyCode): string {
  const digits = minorDigits(currency);
  if (digits === 0) return String(minor);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const scale = 10 ** digits;
  return `${sign}${Math.trunc(abs / scale)}.${String(abs % scale).padStart(digits, "0")}`;
}

/**
 * The regional format money is written in: Funda's Spanish audience is in Argentina, where "$ 5.000"
 * is the habit; plain "es" would print "5000,00 ARS".
 */
export function moneyLocale(locale: string): string {
  return locale === "es" ? "es-AR" : locale;
}

/**
 * Display money in a locale ("US$ 3,50", "$ 5.000" in es-AR); the locale decides symbol and
 * separators. Whole amounts show no cents.
 */
export function formatMoney(minor: number, currency: CurrencyCode, locale: string): string {
  const digits = minorDigits(currency);
  const shown = minor % 10 ** digits === 0 ? 0 : digits;
  return new Intl.NumberFormat(moneyLocale(locale), { style: "currency", currency, minimumFractionDigits: shown, maximumFractionDigits: shown }).format(
    minor / 10 ** digits,
  );
}
