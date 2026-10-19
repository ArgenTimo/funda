// Settlements for shows "through the venue" (docs/05, docs/07 step 8), run on the services against
// the local database: the total equals the confirmed amounts to the cent, per currency; the venue
// marks it paid out only once every claim is checked; the artist confirms or disputes; nobody else
// can see or touch it.
import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { createDb } from "../../db/client";
import { NotFoundError, type VenueActor } from "../../server/services/actor";
import { FormError } from "../../server/services/forms";
import * as settlements from "../../server/services/settlements";
import * as stage from "../../server/services/stage";
import { createTestArtist, createTestVenue, deleteTestArtist, deleteTestVenue, type TestArtist, type TestVenue } from "../helpers/accounts";
import { env } from "../helpers/env";
import { actorOf, setUpLiveArtist, startLiveShow } from "../helpers/live-show";

let sql: postgres.Sql;
let handle: ReturnType<typeof createDb>;
let artist: TestArtist;
let stranger: TestArtist;
let bar: TestVenue;
let otherBar: TestVenue;
let songs: string[];

const venueActor = (v: TestVenue): VenueActor => ({ accountId: v.accountId, role: "venue_admin", modules: {}, locale: null, theme: "system", artistId: null, venueId: v.venueId, venueName: v.name, venueSlug: v.slug });
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  handle = createDb(env.databaseUrl, { max: 2 });
  artist = await createTestArtist(sql, "settle");
  stranger = await createTestArtist(sql, "settle-other");
  bar = await createTestVenue(sql, "settle");
  otherBar = await createTestVenue(sql, "settle-other");
  songs = await setUpLiveArtist(sql, artist, { titles: ["Uno", "Dos", "Tres"], lyrics: () => "x" });
  await sql`insert into payout_method (owner_kind, owner_id, type, label, value, currency) values ('venue', ${bar.venueId}, 'alias_cvu', '', 'bar.de.prueba', 'ARS')`;
});

test.afterAll(async () => {
  if (artist) await deleteTestArtist(sql, artist);
  if (stranger) await deleteTestArtist(sql, stranger);
  if (bar) await deleteTestVenue(sql, bar);
  if (otherBar) await deleteTestVenue(sql, otherBar);
  await handle?.close();
  await sql?.end();
});

/** A live show "through the venue" `bar`, as stage mode leaves it. */
async function viaVenueShow() {
  const live = await startLiveShow(artist);
  await sql`update performance set venue_id = ${bar.venueId}, payout_mode = 'via_venue', payout_venue_id = ${bar.venueId} where id = ${live.showId}`;
  return live;
}

/** A claim as the live page records it through the venue: known amounts in the account's currency. */
async function venueTip(showId: string, amountLocal: number, localCurrency = "ARS") {
  const [row] = await sql`
    insert into tip (performance_id, receiver_kind, artist_id, venue_id, amount, currency, amount_usd, amount_local, local_currency, device_hash)
    values (${showId}, 'venue_for_artist', ${artist.artistId}, ${bar.venueId}, ${amountLocal}, ${localCurrency}, 1, ${amountLocal}, ${localCurrency}, ${`e2e-${randomUUID()}`})
    returning id`;
  return row!.id as string;
}

async function request(showId: string, songId: string, amountLocal: number, status: string) {
  const [row] = await sql`
    insert into song_request (performance_id, song_id, amount, currency, amount_usd, amount_local, local_currency, device_hash, status_token_hash, status)
    values (${showId}, ${songId}, ${amountLocal}, 'ARS', 1, ${amountLocal}, 'ARS', ${`e2e-${randomUUID()}`}, ${`e2e-${randomUUID()}`}, ${status})
    returning id`;
  return row!.id as string;
}

const settlementsOf = (showId: string) => sql`select id, currency, total_local, status, note from settlement where performance_id = ${showId} order by currency`;

test("the total is the confirmed amounts to the cent, per currency; paying out waits for every claim; the artist confirms", async () => {
  const live = await viaVenueShow();
  const me = actorOf(artist);
  const venue = venueActor(bar);
  try {
    const byArtist = await venueTip(live.showId, 360_050);
    const byVenue = await venueTip(live.showId, 99_999);
    const dollars = await venueTip(live.showId, 501, "USD");
    const rejected = await venueTip(live.showId, 5_000);
    const late = await venueTip(live.showId, 7_777);
    const message = await venueTip(live.showId, 0);
    const paid = await request(live.showId, songs[1]!, 1_200, "paid_claimed");
    await request(live.showId, songs[2]!, 9_999, "accepted");

    // Money that reached a venue somebody runs is the venue's to confirm: an artist confirming it
    // would write a debt the venue never agreed to (docs/08).
    await expect(stage.confirmTip(handle.db, me, byArtist)).rejects.toMatchObject({ reason: "venueChecks" });
    await expect(stage.confirmRequestPayment(handle.db, me, paid)).rejects.toMatchObject({ reason: "venueChecks" });
    const feed = (await stage.getStage(handle.db, me))!.feed;
    expect(feed.tips.find((tip) => tip.id === byArtist)).toMatchObject({ venueChecks: true });
    // A message of 0 through the venue is still the artist's to mark as seen.
    expect(feed.tips.find((tip) => tip.id === message)).toMatchObject({ venueChecks: false });
    await settlements.answerVenueTip(handle.db, venue, byArtist, "confirmed");
    await settlements.answerVenueTip(handle.db, venue, byVenue, "confirmed");
    await settlements.answerVenueTip(handle.db, venue, dollars, "confirmed");
    await settlements.answerVenueTip(handle.db, venue, rejected, "rejected");
    await settlements.confirmVenueRequest(handle.db, venue, paid);
    // A repeated tap on a slow network changes nothing.
    await settlements.confirmVenueRequest(handle.db, venue, paid);
    expect((await sql`select status, paid_confirmed_at from song_request where id = ${paid}`)[0]).toMatchObject({ status: "paid_confirmed" });
    expect((await sql`select paid_confirmed_at from song_request where id = ${paid}`)[0]!.paid_confirmed_at).not.toBeNull();
    // While the show is on there is nothing to settle yet.
    expect(await settlementsOf(live.showId)).toHaveLength(0);

    await live.end();
    // The unpaid request that was not played is not money; the message and the rejected claim neither.
    expect(await settlementsOf(live.showId)).toEqual([
      expect.objectContaining({ currency: "ARS", total_local: String(360_050 + 99_999 + 1_200), status: "open" }),
      expect.objectContaining({ currency: "USD", total_local: "501", status: "open" }),
    ]);

    // The venue sees the claim still unchecked, never the message.
    const claims = await settlements.listVenueClaims(handle.db, venue);
    expect(claims.map((c) => c.id)).toEqual([late]);
    expect(claims.map((c) => c.id)).not.toContain(message);
    const ars = (await settlementsOf(live.showId))[0]!;
    await expect(settlements.markSettlementPaidOut(handle.db, venue, ars.id)).rejects.toMatchObject({ reason: "claimsPending" });

    // Confirmed after the show: it joins the open settlement.
    await settlements.answerVenueTip(handle.db, venue, late, "confirmed");
    expect((await settlementsOf(live.showId))[0]).toMatchObject({ total_local: String(360_050 + 99_999 + 1_200 + 7_777) });
    await settlements.markSettlementPaidOut(handle.db, venue, ars.id);
    await settlements.markSettlementPaidOut(handle.db, venue, ars.id);

    const [view] = (await settlements.listArtistSettlements(handle.db, me)).filter((s) => s.id === ars.id);
    expect(view).toMatchObject({ status: "paid_out", total: 469_026, venueName: bar.name, currency: "ARS" });
    expect(view!.paidOutAt).not.toBeNull();
    // Both sides read the same ledger, and it adds up to the total.
    expect(view!.ledger.map((e) => e.amountLocal).reduce((a, b) => a + b, 0)).toBe(view!.total);
    expect(view!.ledger.map((e) => e.kind).sort()).toEqual(["request", "tip", "tip", "tip"]);
    const [venueView] = (await settlements.listVenueSettlements(handle.db, venue)).filter((s) => s.id === ars.id);
    expect(venueView!.ledger).toEqual(view!.ledger);
    expect(await settlements.countOpenSettlements(handle.db, { artistId: artist.artistId })).toBe(1);

    await settlements.confirmSettlement(handle.db, me, ars.id);
    expect((await sql`select status, artist_confirmed_at from settlement where id = ${ars.id}`)[0]).toMatchObject({ status: "confirmed" });
    expect((await sql`select artist_confirmed_at from settlement where id = ${ars.id}`)[0]!.artist_confirmed_at).not.toBeNull();
    // Closed: the venue cannot reopen it by paying out again.
    await expect(settlements.markSettlementPaidOut(handle.db, venue, ars.id)).rejects.toThrow();
  } finally {
    await live.close();
  }
});

test("a dispute carries a note; the venue pays out again and the artist confirms", async () => {
  const live = await viaVenueShow();
  const me = actorOf(artist);
  const venue = venueActor(bar);
  try {
    await settlements.answerVenueTip(handle.db, venue, await venueTip(live.showId, 25_000), "confirmed");
    await live.end();
    const [open] = await settlementsOf(live.showId);
    // The artist cannot confirm money the venue has not said it paid.
    await expect(settlements.confirmSettlement(handle.db, me, open!.id)).rejects.toThrow();
    await expect(settlements.disputeSettlement(handle.db, me, open!.id, form({ disputeNote: "   " }))).rejects.toBeInstanceOf(FormError);
    await settlements.disputeSettlement(handle.db, me, open!.id, form({ disputeNote: "Me dieron 200, no 250" }));
    expect((await settlementsOf(live.showId))[0]).toMatchObject({ status: "disputed", note: "Me dieron 200, no 250" });
    const [venueView] = (await settlements.listVenueSettlements(handle.db, venue)).filter((s) => s.id === open!.id);
    expect(venueView!.note).toBe("Me dieron 200, no 250");
    await settlements.markSettlementPaidOut(handle.db, venue, open!.id);
    await settlements.confirmSettlement(handle.db, me, open!.id);
    expect((await settlementsOf(live.showId))[0]).toMatchObject({ status: "confirmed" });
  } finally {
    await live.close();
  }
});

test("a show with the artist's own details opens no settlement", async () => {
  const live = await startLiveShow(artist);
  try {
    const [row] = await sql`
      insert into tip (performance_id, receiver_kind, artist_id, amount, currency, amount_usd, amount_local, local_currency, device_hash)
      values (${live.showId}, 'artist', ${artist.artistId}, 1000, 'ARS', 1, 1000, 'ARS', ${`e2e-${randomUUID()}`}) returning id`;
    await stage.confirmTip(handle.db, actorOf(artist), row!.id as string);
    await live.end();
    expect(await settlementsOf(live.showId)).toHaveLength(0);
  } finally {
    await live.close();
  }
});

test("another venue and another artist can neither see nor touch a settlement or a claim", async () => {
  const live = await viaVenueShow();
  try {
    const claim = await venueTip(live.showId, 1_000);
    const paid = await request(live.showId, songs[0]!, 2_000, "paid_claimed");
    const intruder = venueActor(otherBar);
    await expect(settlements.answerVenueTip(handle.db, intruder, claim, "confirmed")).rejects.toBeInstanceOf(NotFoundError);
    await expect(settlements.confirmVenueRequest(handle.db, intruder, paid)).rejects.toBeInstanceOf(NotFoundError);
    expect(await settlements.listVenueClaims(handle.db, intruder)).toEqual([]);
    await settlements.answerVenueTip(handle.db, venueActor(bar), claim, "confirmed");
    await settlements.confirmVenueRequest(handle.db, venueActor(bar), paid);
    await live.end();
    const [mine] = await settlementsOf(live.showId);
    expect(mine).toMatchObject({ total_local: "3000" });

    expect(await settlements.listVenueSettlements(handle.db, intruder)).toEqual([]);
    expect(await settlements.listArtistSettlements(handle.db, actorOf(stranger))).toEqual([]);
    await expect(settlements.markSettlementPaidOut(handle.db, intruder, mine!.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(settlements.confirmSettlement(handle.db, actorOf(stranger), mine!.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(settlements.disputeSettlement(handle.db, actorOf(stranger), mine!.id, form({ disputeNote: "x" }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(settlements.markSettlementPaidOut(handle.db, intruder, "not-a-uuid")).rejects.toBeInstanceOf(NotFoundError);
    expect((await settlementsOf(live.showId))[0]).toMatchObject({ status: "open" });
  } finally {
    await live.close();
  }
});

test("stage mode says when the show's venue has no payout details for listeners", async () => {
  const live = await viaVenueShow();
  try {
    expect((await stage.getStage(handle.db, actorOf(artist)))!.show).toMatchObject({ venueName: bar.name, payoutMode: "via_venue", venueCanReceive: true });
    await sql`update performance set venue_id = ${otherBar.venueId}, payout_venue_id = ${otherBar.venueId} where id = ${live.showId}`;
    expect((await stage.getStage(handle.db, actorOf(artist)))!.show).toMatchObject({ venueName: otherBar.name, venueCanReceive: false });
  } finally {
    await live.end();
    await live.close();
  }
});

test("once money is on its way, tonight's payout mode stays as it is", async () => {
  const live = await viaVenueShow();
  const me = actorOf(artist);
  try {
    // A message is not money: switching is still fine.
    await venueTip(live.showId, 0);
    await stage.setPayoutMode(handle.db, me, live.showId, form({ payoutMode: "artist_direct" }));
    await stage.setPayoutMode(handle.db, me, live.showId, form({ payoutMode: "via_venue" }));
    await venueTip(live.showId, 1_000);
    await expect(stage.setPayoutMode(handle.db, me, live.showId, form({ payoutMode: "artist_direct" }))).rejects.toMatchObject({ reason: "moneyAlready" });
    expect((await sql`select payout_mode from performance where id = ${live.showId}`)[0]).toEqual({ payout_mode: "via_venue" });
  } finally {
    await live.end();
    await live.close();
  }
});

test("through a venue nobody runs, the artist confirms and keeps the ledger alone: no settlement to pay out", async () => {
  const [unrun] = await sql`insert into venue (slug, name, city, country) values (${`e2e-unrun-${randomUUID().slice(0, 8)}`}, 'E2E Unrun Bar', 'Salta', 'AR') returning id`;
  const live = await startLiveShow(artist);
  try {
    await sql`update performance set venue_id = ${unrun!.id}, payout_mode = 'via_venue', payout_venue_id = ${unrun!.id} where id = ${live.showId}`;
    const [row] = await sql`
      insert into tip (performance_id, receiver_kind, artist_id, venue_id, amount, currency, amount_usd, amount_local, local_currency, device_hash)
      values (${live.showId}, 'venue_for_artist', ${artist.artistId}, ${unrun!.id}, 4200, 'ARS', 1, 4200, 'ARS', ${`e2e-${randomUUID()}`}) returning id`;
    await stage.confirmTip(handle.db, actorOf(artist), row!.id as string);
    await live.end();
    // Nobody could pay it out: no settlement is opened, the confirmed tip is the artist's record.
    expect(await settlementsOf(live.showId)).toHaveLength(0);
    expect((await sql`select status from tip where id = ${row!.id}`)[0]).toEqual({ status: "confirmed" });
  } finally {
    await live.close();
    await sql`delete from settlement where venue_id = ${unrun!.id}`;
    await sql`delete from tip where venue_id = ${unrun!.id}`;
    await sql`update performance set venue_id = null, payout_venue_id = null where venue_id = ${unrun!.id}`;
    await sql`delete from venue where id = ${unrun!.id}`;
  }
});

test("confirmations running at the same time, and with the end of the show, all reach the total", async () => {
  const live = await viaVenueShow();
  const venue = venueActor(bar);
  try {
    const amounts = [1_001, 2_002, 3_003, 4_004, 5_005, 6_006];
    const tips = await Promise.all(amounts.map((amount) => venueTip(live.showId, amount)));
    // Separate connections, so the transactions really overlap.
    const pool = createDb(env.databaseUrl, { max: 8 });
    try {
      await Promise.all([
        ...tips.slice(0, 3).map((id) => settlements.answerVenueTip(pool.db, venue, id, "confirmed")),
        stage.endShow(pool.db, actorOf(artist), live.showId, new Date()),
      ]);
      await Promise.all(tips.slice(3).map((id) => settlements.answerVenueTip(pool.db, venue, id, "confirmed")));
    } finally {
      await pool.close();
    }
    expect((await settlementsOf(live.showId))[0]).toMatchObject({ total_local: String(amounts.reduce((a, b) => a + b, 0)) });
  } finally {
    await live.close();
  }
});
