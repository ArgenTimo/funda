// Rules the database itself enforces (docs/01 fairness rules, docs/03, docs/05), and the public
// views' row filters seen as the anon role. Every test runs in a transaction that is rolled back,
// so the seeded data is left as it was.
import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { loadLocalEnv } from "../../scripts/lib/load-env";
import { OWNER_ARTIST } from "../../scripts/lib/seed-data";

loadLocalEnv();

const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
const FK_VIOLATION = "23503";

let sql: postgres.Sql;

test.beforeAll(() => {
  sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
});

test.afterAll(async () => {
  await sql?.end();
});

class Rollback extends Error {}

/** Run `fn` in a transaction and always roll it back. */
async function inRollback(fn: (tx: postgres.TransactionSql) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      await fn(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

/** Expect `statement` to fail with `code`, inside a savepoint so the transaction stays usable. */
async function expectViolation(tx: postgres.TransactionSql, code: string, statement: (sp: postgres.TransactionSql) => Promise<unknown>) {
  const error = await tx.savepoint(statement).then(
    () => null,
    (e: { code?: string }) => e,
  );
  expect(error?.code, `expected SQLSTATE ${code}`).toBe(code);
}

async function fixture(tx: postgres.TransactionSql) {
  const [owner] = await tx`select a.id, a.account_id from artist a where a.slug = ${OWNER_ARTIST.slug}`;
  const songs = await tx`select id from song where artist_id = ${owner!.id} order by sort limit 2`;
  const [venue] = await tx`select id from venue order by slug limit 1`;
  const [show] = await tx`
    insert into performance (artist_id, venue_id, starts_at, status) values (${owner!.id}, ${venue!.id}, now(), 'live')
    returning id`;
  return { artistId: owner!.id as string, accountId: owner!.account_id as string, songA: songs[0]!.id as string, songB: songs[1]!.id as string, venueId: venue!.id as string, showId: show!.id as string };
}

const money = { amount: 300, currency: "USD", amount_usd: 300, amount_local: 360000, local_currency: "ARS" };

test("a second vote from the same device for the same song is refused", async () => {
  await inRollback(async (tx) => {
    const f = await fixture(tx);
    await tx`insert into vote (performance_id, song_id, device_hash) values (${f.showId}, ${f.songA}, 'device-a')`;
    await expectViolation(tx, UNIQUE_VIOLATION, (sp) => sp`insert into vote (performance_id, song_id, device_hash) values (${f.showId}, ${f.songA}, 'device-a')`);
    // Another device, or another song, still counts.
    await tx`insert into vote (performance_id, song_id, device_hash) values (${f.showId}, ${f.songA}, 'device-b')`;
    await tx`insert into vote (performance_id, song_id, device_hash) values (${f.showId}, ${f.songB}, 'device-a')`;
    const [{ votes }] = (await tx`select count(*)::int as votes from vote where performance_id = ${f.showId}`) as unknown as [{ votes: number }];
    expect(votes).toBe(3);
  });
});

test("one review per device per show, and a listener review needs a device", async () => {
  await inRollback(async (tx) => {
    const f = await fixture(tx);
    const review = (sp: postgres.TransactionSql, device: string | null) =>
      sp`insert into review (artist_id, performance_id, rating, device_hash) values (${f.artistId}, ${f.showId}, 5, ${device})`;
    await review(tx, "device-a");
    await expectViolation(tx, UNIQUE_VIOLATION, (sp) => review(sp, "device-a"));
    await expectViolation(tx, CHECK_VIOLATION, (sp) => review(sp, null));
    await expectViolation(tx, CHECK_VIOLATION, (sp) => sp`insert into review (artist_id, rating, device_hash) values (${f.artistId}, 6, 'device-c')`);
  });
});

test("one live show per artist", async () => {
  await inRollback(async (tx) => {
    const f = await fixture(tx);
    await expectViolation(tx, UNIQUE_VIOLATION, (sp) => sp`insert into performance (artist_id, starts_at, status) values (${f.artistId}, now(), 'live')`);
    await tx`insert into performance (artist_id, starts_at, status) values (${f.artistId}, now() + interval '1 day', 'scheduled')`;
  });
});

test("one settlement per currency per show", async () => {
  await inRollback(async (tx) => {
    const f = await fixture(tx);
    const settle = (sp: postgres.TransactionSql, currency: string, total = 0) =>
      sp`insert into settlement (performance_id, venue_id, artist_id, total_local, currency) values (${f.showId}, ${f.venueId}, ${f.artistId}, ${total}, ${currency})`;
    await settle(tx, "ARS");
    await settle(tx, "USD");
    await expectViolation(tx, UNIQUE_VIOLATION, (sp) => settle(sp, "ARS"));
    await expectViolation(tx, CHECK_VIOLATION, (sp) => settle(sp, "BRL", -1));
  });
});

test("a tip names the right receiver and never a negative amount", async () => {
  await inRollback(async (tx) => {
    const f = await fixture(tx);
    const tip = (sp: postgres.TransactionSql, kind: string, artistId: string | null, venueId: string | null, amount = money.amount) =>
      sp`insert into tip (performance_id, receiver_kind, artist_id, venue_id, amount, currency, amount_usd, amount_local, local_currency, device_hash)
         values (${f.showId}, ${kind}, ${artistId}, ${venueId}, ${amount}, ${money.currency}, ${money.amount_usd}, ${money.amount_local}, ${money.local_currency}, 'device-a')`;
    await tip(tx, "artist", f.artistId, null);
    await tip(tx, "venue_for_artist", f.artistId, f.venueId);
    await tip(tx, "venue", null, f.venueId);
    // A message without money is a tip of 0 (docs/03).
    await tip(tx, "artist", f.artistId, null, 0);
    await expectViolation(tx, CHECK_VIOLATION, (sp) => tip(sp, "venue", null, null));
    await expectViolation(tx, CHECK_VIOLATION, (sp) => tip(sp, "venue_for_artist", f.artistId, null));
    await expectViolation(tx, CHECK_VIOLATION, (sp) => tip(sp, "artist", null, f.venueId));
    await expectViolation(tx, CHECK_VIOLATION, (sp) => tip(sp, "artist", f.artistId, null, -100));
  });
});

test("a song that money rows point at cannot be deleted", async () => {
  await inRollback(async (tx) => {
    const f = await fixture(tx);
    await tx`insert into song_request (performance_id, song_id, amount, currency, amount_usd, amount_local, local_currency, device_hash, status_token_hash)
             values (${f.showId}, ${f.songA}, ${money.amount}, ${money.currency}, ${money.amount_usd}, ${money.amount_local}, ${money.local_currency}, 'device-a', 'hash')`;
    await expectViolation(tx, FK_VIOLATION, (sp) => sp`delete from song where id = ${f.songA}`);
    await tx`delete from song where id = ${f.songB}`;
  });
});

test.describe("public views, as the anon role", () => {
  async function asAnon(tx: postgres.TransactionSql, query: (sp: postgres.TransactionSql) => Promise<postgres.Row[]>): Promise<postgres.Row[]> {
    // SET LOCAL lasts until the end of the transaction, not the savepoint: switch back explicitly.
    await tx`set local role anon`;
    try {
      return (await tx.savepoint(query)) as postgres.Row[];
    } finally {
      await tx`reset role`;
    }
  }

  test("hidden reviews, disabled payout methods and cancelled shows stay out", async () => {
    await inRollback(async (tx) => {
      const f = await fixture(tx);
      const [shown] = await tx`insert into review (artist_id, rating, author_kind) values (${f.artistId}, 4, 'venue') returning id`;
      const [hidden] = await tx`insert into review (artist_id, rating, author_kind, hidden) values (${f.artistId}, 1, 'venue', true) returning id`;
      const [off] = await tx`insert into payout_method (owner_kind, owner_id, type, label, value, currency, enabled)
                              values ('artist', ${f.artistId}, 'other', 'off', 'off', 'USD', false) returning id`;
      const [cancelled] = await tx`insert into performance (artist_id, starts_at, status) values (${f.artistId}, now(), 'cancelled') returning id`;

      const reviews = await asAnon(tx, (sp) => sp`select id from public_reviews`);
      expect(reviews.map((r) => r.id)).toContain(shown!.id);
      expect(reviews.map((r) => r.id)).not.toContain(hidden!.id);
      const methods = await asAnon(tx, (sp) => sp`select id from public_payout_methods`);
      expect(methods.length).toBeGreaterThan(0);
      expect(methods.map((m) => m.id)).not.toContain(off!.id);
      const shows = await asAnon(tx, (sp) => sp`select id from public_performance`);
      expect(shows.map((s) => s.id)).toContain(f.showId);
      expect(shows.map((s) => s.id)).not.toContain(cancelled!.id);
    });
  });

  test("a disabled artist account disappears with its songs, shows and payout methods", async () => {
    await inRollback(async (tx) => {
      const f = await fixture(tx);
      // Give every view something to hide first, so a zero below means "filtered", not "empty".
      await tx`insert into queue_item (performance_id, song_id, position) values (${f.showId}, ${f.songA}, 1)`;
      await tx`insert into review (artist_id, performance_id, rating, device_hash) values (${f.artistId}, ${f.showId}, 5, 'device-a')`;
      await tx`insert into vote (performance_id, song_id, device_hash) values (${f.showId}, ${f.songA}, 'device-a')`;
      const views = ["public_artist", "public_song", "public_performance", "public_payout_methods", "public_queue", "public_reviews", "public_vote_count"];
      // The seed's venue has payout methods of its own: count only the artist's.
      const rowsOf = (view: string) =>
        asAnon(tx, (sp) => (view === "public_payout_methods" ? sp`select 1 from ${sp(view)} where owner_kind = 'artist'` : sp`select 1 from ${sp(view)}`));
      for (const view of views) {
        const rows = await rowsOf(view);
        expect(rows.length, `${view} before disabling`).toBeGreaterThan(0);
      }
      await tx`update account set disabled_at = now() where id = ${f.accountId}`;
      for (const view of views) {
        const rows = await rowsOf(view);
        expect(rows.length, view).toBe(0);
      }
    });
  });

  test("a venue whose admin is disabled disappears with its payout methods; unclaimed venues stay", async () => {
    await inRollback(async (tx) => {
      const f = await fixture(tx);
      await tx`insert into payout_method (owner_kind, owner_id, type, label, value, currency) values ('venue', ${f.venueId}, 'alias_cvu', 'Bar', 'bar.alias', 'ARS')`;
      await tx`update venue set claimed_by_account_id = ${f.accountId} where id = ${f.venueId}`;
      const before = await asAnon(tx, (sp) => sp`select id from public_venue`);
      expect(before.map((v) => v.id)).toContain(f.venueId);
      const venueMethods = async () => asAnon(tx, (sp) => sp`select id from public_payout_methods where owner_kind = 'venue' and owner_id = ${f.venueId}`);
      expect((await venueMethods()).length).toBe(1);

      await tx`update account set disabled_at = now() where id = ${f.accountId}`;
      const after = await asAnon(tx, (sp) => sp`select id from public_venue`);
      expect(after.map((v) => v.id)).not.toContain(f.venueId);
      expect(after.length).toBe(before.length - 1);
      expect((await venueMethods()).length).toBe(0);
    });
  });

  test("rates reach the public view only when the artist shows them to bars", async () => {
    await inRollback(async (tx) => {
      const f = await fixture(tx);
      const rates = { items: [{ id: "3d2b1f0e-6c1d-4f8e-9b7a-5e4d3c2b1a00", label: "Bar night", kind: "fixed", amount: 150000, currency: "ARS" }] };
      await tx`update artist set rates = ${tx.json(rates)}, visible_to_venues = false where id = ${f.artistId}`;
      const [hidden] = await asAnon(tx, (sp) => sp`select rates from public_artist where id = ${f.artistId}`);
      expect(hidden!.rates).toBeNull();
      await tx`update artist set visible_to_venues = true where id = ${f.artistId}`;
      const [shown] = await asAnon(tx, (sp) => sp`select rates from public_artist where id = ${f.artistId}`);
      expect(shown!.rates).toEqual(rates);
    });
  });

  test("the account holder's name reaches listeners with the payout details", async () => {
    await inRollback(async (tx) => {
      const f = await fixture(tx);
      await tx`insert into payout_method (owner_kind, owner_id, type, label, value, holder_name, currency)
               values ('artist', ${f.artistId}, 'alias_cvu', '', 'ana.guitarra', 'Ana Pérez', 'ARS')`;
      const rows = await asAnon(tx, (sp) => sp`select value, holder_name from public_payout_methods where owner_id = ${f.artistId}`);
      expect(rows).toContainEqual({ value: "ana.guitarra", holder_name: "Ana Pérez" });
    });
  });

  test("lyrics are not readable from any view, even by name", async () => {
    await inRollback(async (tx) => {
      const error = await asAnon(tx, (sp) => sp`select lyrics_chords from public_song`).then(
        () => null,
        (e: { code?: string }) => e,
      );
      expect(error?.code).toBe("42703");
    });
  });
});

test("a function added to public later is not executable by the API roles", async () => {
  await inRollback(async (tx) => {
    await tx`create function public.funda_probe() returns int language sql as 'select 1'`;
    const [row] = await tx`
      select has_function_privilege('anon', 'public.funda_probe()', 'execute') as anon,
             has_function_privilege('authenticated', 'public.funda_probe()', 'execute') as authenticated`;
    expect(row).toEqual({ anon: false, authenticated: false });
  });
});
