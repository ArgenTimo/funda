// A second artist cannot read or change the first artist's rows through any dashboard operation that
// takes an id (supabase-access skill: "a second account cannot act on the first account's rows").
// Runs the server-side services directly against the local database.
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { createDb } from "../../db/client";
import type { ArtistActor } from "../../server/services/actor";
import { NotFoundError } from "../../server/services/actor";
import { createPayoutMethod, deletePayoutMethod, listPayoutMethods, setPayoutMethodEnabled, updatePayoutMethod } from "../../server/services/payout-methods";
import { cancelShow, createShow, createSlot, deleteSlot, listShows, listSlots, updateShow } from "../../server/services/schedule";
import { getArtist } from "../../server/services/profile";
import { addRate, deleteRate, moveRate, rateItems, updateRate } from "../../server/services/rates";
import { updateSettings } from "../../server/services/settings";
import { archiveSong, createSong, getSong, listSongs, moveSong, restoreSong, updateSong } from "../../server/services/songs";
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";

let sql: postgres.Sql;
let handle: ReturnType<typeof createDb>;
let owner: TestArtist;
let intruder: TestArtist;

const actorOf = (a: TestArtist): ArtistActor => ({ accountId: a.accountId, artistId: a.artistId, role: "artist", modules: {}, locale: null, theme: "system" });

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  handle = createDb(env.databaseUrl, { max: 2 });
  owner = await createTestArtist(sql, "owner");
  intruder = await createTestArtist(sql, "intruder");
});

test.afterAll(async () => {
  for (const a of [owner, intruder]) if (a) await deleteTestArtist(sql, a);
  await handle?.close();
  await sql?.end();
});

test("songs: every id-taking operation refuses another artist's song", async () => {
  const db = handle.db;
  const mine = actorOf(owner);
  const theirs = actorOf(intruder);
  const id = await createSong(db, mine, form({ title: "Owner song", lyricsChords: "owner-only lyrics" }));
  await createSong(db, mine, form({ title: "Second owner song" }));

  const attempts: Array<[string, () => Promise<unknown>]> = [
    ["getSong", () => getSong(db, theirs, id)],
    ["updateSong", () => updateSong(db, theirs, id, form({ title: "Hijacked" }))],
    ["archiveSong", () => archiveSong(db, theirs, id)],
    ["restoreSong", () => restoreSong(db, theirs, id)],
    ["moveSong", () => moveSong(db, theirs, id, "down")],
  ];
  for (const [name, attempt] of attempts) await expect(attempt(), name).rejects.toBeInstanceOf(NotFoundError);

  const song = await getSong(db, mine, id);
  expect(song).toMatchObject({ title: "Owner song", lyricsChords: "owner-only lyrics", archivedAt: null, sort: 1 });
  expect(await listSongs(db, theirs)).toHaveLength(0);
});

test("payout methods: every id-taking operation refuses another artist's method", async () => {
  const db = handle.db;
  const mine = actorOf(owner);
  const theirs = actorOf(intruder);
  await createPayoutMethod(db, mine, form({ type: "alias_cvu", label: "Owner alias", value: "owner.alias", currency: "ARS" }));
  const [method] = await listPayoutMethods(db, mine);

  const attempts: Array<[string, () => Promise<unknown>]> = [
    ["updatePayoutMethod", () => updatePayoutMethod(db, theirs, method!.id, form({ type: "alias_cvu", label: "x", value: "intruder.alias", currency: "ARS" }))],
    ["setPayoutMethodEnabled", () => setPayoutMethodEnabled(db, theirs, method!.id, false)],
    ["deletePayoutMethod", () => deletePayoutMethod(db, theirs, method!.id)],
  ];
  for (const [name, attempt] of attempts) await expect(attempt(), name).rejects.toBeInstanceOf(NotFoundError);

  const [after] = await listPayoutMethods(db, mine);
  expect(after).toMatchObject({ id: method!.id, value: "owner.alias", enabled: true });
  expect(await listPayoutMethods(db, theirs)).toHaveLength(0);
});

test("rates: another artist's rate id is unknown to every operation", async () => {
  const db = handle.db;
  const mine = actorOf(owner);
  const theirs = actorOf(intruder);
  await addRate(db, mine, form({ label: "Owner rate", kind: "fixed", amount: "100", currency: "USD" }));
  await addRate(db, theirs, form({ label: "Intruder rate", kind: "tips" }));
  const [rate] = rateItems((await getArtist(db, mine)).rates);

  const attempts: Array<[string, () => Promise<unknown>]> = [
    ["updateRate", () => updateRate(db, theirs, form({ id: rate!.id, label: "Hijacked", kind: "thanks" }))],
    ["moveRate", () => moveRate(db, theirs, form({ id: rate!.id }), "up")],
    ["deleteRate", () => deleteRate(db, theirs, form({ id: rate!.id }))],
  ];
  for (const [name, attempt] of attempts) await expect(attempt(), name).rejects.toBeInstanceOf(NotFoundError);

  expect(rateItems((await getArtist(db, mine)).rates)).toEqual([{ id: rate!.id, label: "Owner rate", kind: "fixed", amount: 10000, currency: "USD" }]);
  expect(rateItems((await getArtist(db, theirs)).rates).map((r) => r.label)).toEqual(["Intruder rate"]);
});

test("shows and slots: every id-taking operation refuses another artist's rows", async () => {
  const db = handle.db;
  const mine = actorOf(owner);
  const theirs = actorOf(intruder);
  const now = new Date("2030-01-01T00:00:00Z");
  await createShow(db, mine, form({ venueId: "", startsAt: "2030-05-10T21:00", endsAt: "" }), now);
  await createSlot(db, mine, form({ mode: "once", date: "2030-05-14", from: "20:00", to: "23:00" }), now);
  const [show] = (await listShows(db, mine, now)).upcoming;
  const [slot] = await listSlots(db, mine, now);

  const attempts: Array<[string, () => Promise<unknown>]> = [
    ["updateShow", () => updateShow(db, theirs, show!.id, form({ venueId: "", startsAt: "2030-06-01T21:00", endsAt: "" }), now)],
    ["cancelShow", () => cancelShow(db, theirs, show!.id)],
    ["deleteSlot", () => deleteSlot(db, theirs, slot!.id)],
  ];
  for (const [name, attempt] of attempts) await expect(attempt(), name).rejects.toBeInstanceOf(NotFoundError);

  const [stillMine] = (await listShows(db, mine, now)).upcoming;
  expect(stillMine).toMatchObject({ id: show!.id, status: "scheduled" });
  expect(stillMine!.startsAt.toISOString()).toBe("2030-05-11T00:00:00.000Z");
  expect(await listSlots(db, mine, now)).toHaveLength(1);
  expect((await listShows(db, theirs, now)).upcoming).toHaveLength(0);
});

test("cancelling an already cancelled show is a no-op, not an error", async () => {
  const db = handle.db;
  const mine = actorOf(owner);
  const now = new Date("2030-01-01T00:00:00Z");
  await createShow(db, mine, form({ venueId: "", startsAt: "2031-01-10T21:00", endsAt: "" }), now);
  const show = (await listShows(db, mine, now)).upcoming.find((s) => s.startsAt.toISOString() === "2031-01-11T00:00:00.000Z")!;
  await cancelShow(db, mine, show.id);
  await expect(cancelShow(db, mine, show.id)).resolves.toBeUndefined();
});

test("saving settings keeps the modules the form did not show", async () => {
  const db = handle.db;
  await sql`update account set modules = ${sql.json({ venue_tips: true, tips: true })} where id = ${owner.accountId}`;
  const actor = { ...actorOf(owner), modules: { venue_tips: true, tips: true } };
  // An artist's form shows "tips" (left unchecked here) but not the venue-only modules.
  await updateSettings(db, actor, form({ locale: "en", theme: "system", shownModules: "tips,live" }));
  const [row] = await sql`select modules from account where id = ${owner.accountId}`;
  expect(row!.modules).toMatchObject({ venue_tips: true, tips: false, live: false });
});

test("a malformed id is refused the same way as a foreign one", async () => {
  const db = handle.db;
  const theirs = actorOf(intruder);
  for (const bad of ["", "not-a-uuid", "1; drop table song"]) {
    await expect(getSong(db, theirs, bad)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deletePayoutMethod(db, theirs, bad)).rejects.toBeInstanceOf(NotFoundError);
    await expect(cancelShow(db, theirs, bad)).rejects.toBeInstanceOf(NotFoundError);
  }
});
