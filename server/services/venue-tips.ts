import { and, desc, eq, gt, gte, or, sql } from "drizzle-orm";
import type { z } from "zod";

import type { Db } from "@/db/client";
import { account, tip } from "@/db/schema";
import type { CurrencyCode } from "@/lib/domain/currency";
import { settlementTotals, type SettlementTotal } from "@/lib/domain/settlement";
import { normalizeModules } from "@/lib/modules";
import { PublicActionError } from "@/lib/public-action";
import { NotFoundError, type VenueActor } from "./actor";
import { uuid } from "./forms";
import { getRates } from "./fx";
import { priceTip, type PublicPayoutMethod, type venueTipInput } from "./listener";
import { moveTip } from "./money-moves";

// The venue's own tips (docs/05 "Venue's own tips"): `/v/[slug]/tip` collects tips for the staff,
// with no artist and no show involved. The page is open only for a venue someone runs with the
// venue_tips module on (public_venue.tip_page), because only the venue admin confirms these tips.

export type VenueTipPage = {
  venue: { slug: string; name: string; logoUrl: string | null };
  /** Empty means the venue is not collecting right now: the page says so, it offers no case. */
  payoutMethods: PublicPayoutMethod[];
  rates: Partial<Record<CurrencyCode, string>>;
};

async function publicVenue(db: Db, slug: string) {
  const [row] = await db.execute<{ id: string; slug: string; name: string; logo_url: string | null; tip_page: boolean }>(
    sql`select id, slug, name, logo_url, tip_page from public_venue where slug = ${slug}`,
  );
  return row?.tip_page ? row : null;
}

async function venueMethods(db: Db, venueId: string): Promise<PublicPayoutMethod[]> {
  const rows = await db.execute<{ id: string; type: PublicPayoutMethod["type"]; label: string; value: string; currency: string; holder_name: string | null }>(
    sql`select id, type, label, value, currency, holder_name from public_payout_methods where owner_kind = 'venue' and owner_id = ${venueId} order by sort`,
  );
  return [...rows].map((r) => ({ id: r.id, type: r.type, label: r.label, value: r.value, currency: r.currency, holderName: r.holder_name, throughVenue: false }));
}

export async function getVenueTipPage(db: Db, slug: string, now: Date): Promise<VenueTipPage | null> {
  const found = await publicVenue(db, slug);
  if (!found) return null;
  const [methods, table] = await Promise.all([venueMethods(db, found.id), getRates(db, now)]);
  return {
    venue: { slug: found.slug, name: found.name, logoUrl: found.logo_url },
    payoutMethods: methods,
    rates: Object.fromEntries(Object.entries(table.rates).map(([currency, rate]) => [currency, String(rate)])) as VenueTipPage["rates"],
  };
}

/** "I sent it" on the venue's tip page: a `claimed` tip for the venue, which its admin confirms. */
export async function createVenueTip(db: Db, input: z.infer<typeof venueTipInput>, deviceHash: string, now: Date) {
  const found = await publicVenue(db, input.venueSlug);
  if (!found) throw new PublicActionError(404, "not_found");
  const priced = await priceTip(db, input, await venueMethods(db, found.id), now);
  await db.insert(tip).values({ performanceId: null, receiverKind: "venue", artistId: null, venueId: found.id, ...priced, deviceHash });
  return { ok: true };
}

export type StaffTip = {
  id: string;
  at: Date;
  status: "claimed" | "confirmed" | "rejected";
  amount: number;
  currency: string;
  amountLocal: number;
  localCurrency: string;
  comment: string | null;
  contact: string | null;
};

export type StaffTips = {
  /** Claims with money, oldest first: what to look for in the account. */
  toCheck: StaffTip[];
  /** The last 30 days: confirmed tips and messages, newest first. */
  recent: StaffTip[];
  /** Confirmed in the last 30 days, one total per currency. */
  totals: SettlementTotal[];
};

const RECENT_DAYS = 30;
const SHOWN = 100;

export async function listStaffTips(db: Db, actor: VenueActor, now: Date): Promise<StaffTips> {
  const since = new Date(now.getTime() - RECENT_DAYS * 24 * 60 * 60 * 1000);
  const columns = {
    id: tip.id,
    at: tip.createdAt,
    status: tip.status,
    amount: tip.amount,
    currency: tip.currency,
    amountLocal: tip.amountLocal,
    localCurrency: tip.localCurrency,
    comment: tip.comment,
    contact: tip.contact,
  };
  const mine = and(eq(tip.venueId, actor.venueId), eq(tip.receiverKind, "venue"));
  const [toCheck, recent, confirmed] = await Promise.all([
    db.select(columns).from(tip).where(and(mine, eq(tip.status, "claimed"), gt(tip.amount, 0))).orderBy(tip.createdAt).limit(SHOWN),
    db
      .select(columns)
      .from(tip)
      .where(and(mine, gte(tip.createdAt, since), or(eq(tip.status, "confirmed"), eq(tip.amount, 0))))
      .orderBy(desc(tip.createdAt))
      .limit(SHOWN),
    db.select({ amountLocal: tip.amountLocal, localCurrency: tip.localCurrency }).from(tip).where(and(mine, eq(tip.status, "confirmed"), gte(tip.createdAt, since))),
  ]);
  return { toCheck, recent, totals: settlementTotals(confirmed) };
}

/** The venue found a staff tip in its account, or found nothing. Only its own tips. */
export async function answerStaffTip(db: Db, actor: VenueActor, tipId: string, to: "confirmed" | "rejected") {
  if (!uuid.safeParse(tipId).success) throw new NotFoundError("tip");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: tip.id, status: tip.status, performanceId: tip.performanceId })
      .from(tip)
      .where(and(eq(tip.id, tipId), eq(tip.venueId, actor.venueId), eq(tip.receiverKind, "venue"), gt(tip.amount, 0)))
      .for("update");
    if (!row) throw new NotFoundError("tip");
    if (row.status === to) return;
    await moveTip(tx, row, to, actor.accountId);
  });
}

/** Open or close the tip page: the venue_tips module of the venue admin's account (CLAUDE.md rule 5). */
export async function setStaffTipPage(db: Db, actor: VenueActor, on: boolean) {
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ modules: account.modules }).from(account).where(eq(account.id, actor.accountId)).for("update");
    if (!row) throw new NotFoundError("account");
    await tx
      .update(account)
      .set({ modules: { ...normalizeModules(row.modules), venue_tips: on } })
      .where(eq(account.id, actor.accountId));
  });
}
