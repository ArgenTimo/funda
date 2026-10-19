import { desc } from "drizzle-orm";

import type { Db } from "@/db/client";
import { fxRate } from "@/db/schema";
import { currencies, type CurrencyCode } from "@/lib/domain/currency";
import { scaledRate, type Rates } from "@/lib/domain/fx";

// Exchange rates (docs/02, docs/08): keyless APIs, fetched at most once a day into `fx_rate`. ARS uses
// the MEP ("bolsa") selling rate from dolarapi.com, the closest to what a visitor really gets; other
// currencies come from open.er-api.com. If a fetch fails the last stored rate stays in force — never
// a silent zero.

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type FetchedRate = { currency: CurrencyCode; rateType: string; rate: string; source: string };
export type RateFetcher = () => Promise<FetchedRate[]>;

export const fetchRates: RateFetcher = async () => {
  const out: FetchedRate[] = [];
  const timeout = () => AbortSignal.timeout(5000);
  try {
    const response = await fetch("https://dolarapi.com/v1/dolares/bolsa", { signal: timeout() });
    if (response.ok) {
      const body = (await response.json()) as { venta?: number };
      if (typeof body.venta === "number" && body.venta > 0) out.push({ currency: "ARS", rateType: "mep", rate: body.venta.toFixed(8), source: "dolarapi.com" });
    }
  } catch {
    // Kept from the last fetch.
  }
  try {
    const response = await fetch("https://open.er-api.com/v6/latest/USD", { signal: timeout() });
    if (response.ok) {
      const body = (await response.json()) as { result?: string; rates?: Record<string, number> };
      if (body.result === "success" && body.rates) {
        for (const currency of currencies) {
          const rate = body.rates[currency];
          if (currency === "USD" || currency === "ARS" || typeof rate !== "number" || rate <= 0) continue;
          out.push({ currency, rateType: "market", rate: rate.toFixed(8), source: "open.er-api.com" });
        }
      }
    }
  } catch {
    // Kept from the last fetch.
  }
  return out;
};

export type RateTable = { rates: Rates; fetchedAt: Date | null };

async function latest(db: Db): Promise<Array<{ currency: string; rate: string; fetchedAt: Date }>> {
  return db
    .selectDistinctOn([fxRate.currency], { currency: fxRate.currency, rate: fxRate.rateToUsd, fetchedAt: fxRate.fetchedAt })
    .from(fxRate)
    .orderBy(fxRate.currency, desc(fxRate.fetchedAt));
}

function toTable(rows: Awaited<ReturnType<typeof latest>>): RateTable {
  const rates: Rates = {};
  let oldest: Date | null = null;
  for (const row of rows) {
    const scaled = scaledRate(row.rate);
    if (!scaled || !(currencies as readonly string[]).includes(row.currency)) continue;
    rates[row.currency as CurrencyCode] = scaled;
    if (!oldest || row.fetchedAt < oldest) oldest = row.fetchedAt;
  }
  return { rates, fetchedAt: oldest };
}

/** After a failed or started refresh, wait this long before trying again (per server instance). */
const RETRY_AFTER_MS = 10 * 60 * 1000;
const refresh = { at: 0, running: null as Promise<void> | null };

async function refreshRates(db: Db, now: Date, fetcher: RateFetcher) {
  const fetched = await fetcher();
  await storeRates(db, fetched, now);
}

/**
 * Today's rates. A page never waits for the rate APIs while stored rates exist: stale ones are served
 * and refreshed in the background, at most once per ten minutes per instance. Only an empty table is
 * filled before answering.
 */
export async function getRates(db: Db, now: Date, fetcher: RateFetcher = fetchRates): Promise<RateTable> {
  const rows = await latest(db);
  const newest = rows.reduce<Date | null>((max, r) => (!max || r.fetchedAt > max ? r.fetchedAt : max), null);
  const fresh = newest !== null && now.getTime() - newest.getTime() < MAX_AGE_MS;
  if (fresh) return toTable(rows);
  if (rows.length === 0) {
    await refreshRates(db, now, fetcher).catch(() => {});
    return toTable(await latest(db));
  }
  if (!refresh.running && now.getTime() - refresh.at >= RETRY_AFTER_MS) {
    refresh.at = now.getTime();
    refresh.running = refreshRates(db, now, fetcher)
      .catch(() => {})
      .finally(() => {
        refresh.running = null;
      });
  }
  return toTable(rows);
}

/** For tests: forget the background refresh state. */
export function resetRateRefresh() {
  refresh.at = 0;
  refresh.running = null;
}

/** For tests and the seed: rates that need no network. */
export async function storeRates(db: Db, rates: FetchedRate[], at: Date) {
  if (rates.length === 0) return;
  await db
    .insert(fxRate)
    .values(rates.map((r) => ({ currency: r.currency, rateType: r.rateType, rateToUsd: r.rate, source: r.source, fetchedAt: at })))
    .onConflictDoNothing();
}
