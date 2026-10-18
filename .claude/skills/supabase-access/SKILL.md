---
name: supabase-access
description: >-
  Who can read and write what in Funda's Supabase project, and through which path — server code
  via Drizzle, the browser via supabase-js, Realtime — with RLS, public views, ownership checks
  and the local stack. ACTIVATE when adding a table, a query, a server action, a policy, a view or
  a realtime channel. Triggers on "RLS", "policy", "public view", "realtime", "supabase". MUST NOT
  rely on RLS for a query that runs as the database owner.
metadata:
  scope: project
  author: funda
user-invocable: true
disable-model-invocation: false
---

## Three paths to the data, and which rule protects each

| Path | Runs as | RLS applies | Funda uses it for |
|---|---|---|---|
| Server code → Drizzle → `DATABASE_URL` | the database owner | **no** | every read and write |
| Browser → supabase-js → anon key / user session | `anon` / `authenticated` | yes | Auth session, Realtime subscriptions — nothing else |
| Server code → supabase-js → service role key | `service_role` | **no** | Auth admin tasks only, if ever |

The first row is the one that surprises people: **a Drizzle query is not protected by RLS.** Every
server query is authorized in code. RLS protects the second path — and that path exists whether
or not the app uses it, because Supabase exposes the `public` schema through its REST API to
anyone holding the anon key, which ships in every page.

## The rules

1. **RLS on every table, from the migration that creates it.** No policy for `anon` on a base
   table. Policies for `authenticated` only where the browser genuinely needs them (none in v0.1).
2. **Public reads go through `public_*` views**, in server code too: a public page selects from
   `public_artist`, `public_song`, `public_performance`, never from the base table. The views list
   columns explicitly (the invariants checker refuses `select *` and private columns in them) and
   filter rows (`hidden = false`, `enabled = true`). Grant `select` on them to `anon`; that is
   deliberate, and it is why they exist.
3. **Every server action starts with an ownership check.** `const { account } = await requireAccount()`
   and then the row's owner compared with it — `artist.accountId`, `venue.claimedByAccountId`. Write
   a test that a second account gets refused for every action that takes an id.
4. **Anonymous writes** happen only in route handlers under `app/api/`, after Turnstile, device and
   rate checks (`anonymous-public-actions` skill), through Drizzle. There is no anon insert policy.
5. **Policies, views and grants live in SQL migrations** you write with
   `pnpm exec drizzle-kit generate --custom --name=<what>`; tables come from the Drizzle schema.
   Never edit a committed migration (the hook refuses); write the next one.

## Realtime: Broadcast for public pages

Public pages subscribe to a **Broadcast** channel (`performance:<id>`), and the server sends to it
after each state change (`nextSong`, accepting a request, a confirmed public tip) with a payload
built from the public view. Do not use Postgres Changes for public pages: it needs an `anon` select
policy on the base table and sends rows as stored, which is exactly how a private column leaks.

The artist's private feed (new tips, claims, requests) uses a private channel with Realtime
Authorization, or polling every few seconds from an authenticated server action — choose the one
the current Supabase documentation makes simpler, record it in docs/08, and keep the fallback: a
live page must keep working by polling every 15 s when the socket does not connect (bar Wi-Fi).

## Local stack

- `supabase start` (Docker must be running) — `supabase status` lists the API URL, the database URL
  on `127.0.0.1:54322`, Studio, and the local mail catcher where magic-link emails arrive.
- `pnpm env:local` writes `.env.local` from `supabase status`. The model never opens that file;
  the settings deny it. If a value is missing, fix the script, not the file.
- `supabase db reset && pnpm db:migrate && pnpm db:seed` rebuilds the local database: the reset
  empties it (it applies only `supabase/migrations/`, which this project does not use), the
  Drizzle migrations in `db/migrations/` and the seed do the rest. Anything hosted
  (`--linked`, `db push`, `link`) is blocked by `prod-guard.sh`: production changes through the
  deploy workflow only.

## Tests worth having from step 2

- the anon key cannot select from any base table (one test looping over the schema's tables);
- `lyrics_chords` is absent from every public view, every public route's response and every
  broadcast payload (the e2e test the non-negotiables require);
- a second account cannot act on the first account's rows, for every server action.
