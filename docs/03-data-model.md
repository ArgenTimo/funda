# 03 — Data model

The core entity is `performance` (a show): the queue, votes, requests, tips, reviews and settlements hang off it. Everything has an owner, so the model is multi-artist and multi-venue from day one.

Money: integer minor units. Every money row stores `amount` + `currency` as entered, and `amount_usd` + `amount_local` (in `local_currency`, the payout method's currency) computed at creation from `fx_rate`, with that rate's `fx_fetched_at` (null only when no conversion was needed). Amounts are never negative (CHECK constraints). Rows that money points at (`song`, and the `artist` / `venue` a tip names) cannot be deleted: archive or disable instead.

## Tables

| Table | Key fields | Notes |
| --- | --- | --- |
| `account` | id, email, role (`artist` / `venue_admin` / `admin`), locale, theme (`system` / `light` / `dark`), modules (jsonb), disabled_at | `id` is the Supabase Auth user id. `modules` = enabled module flags (`lib/modules.ts`; missing = off). `disabled_at` set by the admin hides the account from every public view: its artist with songs, shows, reviews and payout methods, and a venue it claimed with that venue's payout methods |
| `artist` | id, account_id, slug, display_name, tagline, bio, photo_url, video_url, socials (jsonb), accent_color, kind (`bar` / `street` / `both`), terms_text, rates (jsonb: `items` = list of {id, label, kind = `thanks` / `tips` / `fixed` / `from` / `per_hour` / `per_set`, amount in minor units, currency, note}, `note`), visible_to_venues | `slug` used in URLs and QR. `public_artist.rates` is null unless `visible_to_venues` |
| `venue` | id, slug, name, lat, lng, address, city, country, claimed_by_account_id (nullable), has_live_music, logo_url, accent_color | Can exist unclaimed (created by admin) |
| `payout_method` | id, owner_kind (`artist` / `venue`), owner_id, type (`mp_link` / `alias_cvu` / `paypal` / `other`), label (empty = named by its type), value, holder_name, currency, enabled, sort | Shown to listeners. `alias_cvu` holds a checked CBU/CVU (22 digits) or an alias; links are https |
| `song` | id, artist_id, title, original_artist, key, duration_sec, lyrics_chords (text, PRIVATE), spotify_url, requestable, min_request_amount_usd, sort, archived_at | `lyrics_chords` never leaves owner-only queries. Removing a song sets `archived_at` (money rows may point at it); archived songs leave `public_song` |
| `artist_venue_note` | artist_id, venue_id, status (`none` / `card_given` / `requested` / `played`), note | "My venues" map layer |
| `performance` | id, artist_id, venue_id (nullable), lat, lng (street), starts_at, ends_at, status (`scheduled` / `live` / `ended` / `cancelled`), current_song_id, source (`booking` / `manual` / `street_checkin`), payout_mode (`artist_direct` / `via_venue`), payout_venue_id (nullable) | Live state and where money goes |
| `queue_item` | id, performance_id, song_id, position, origin (`setlist` / `vote` / `request`), request_id (nullable), state (`queued` / `playing` / `played` / `skipped`), started_at | Order decided by the artist; `started_at` drives the stage timer |
| `vote` | performance_id, song_id, device_hash, created_at | Unique (performance_id, song_id, device_hash) |
| `song_request` | id, performance_id, song_id, amount, currency, amount_usd, amount_local, local_currency, fx_fetched_at, comment, contact, device_hash, status_token_hash, status (`pending` / `accepted` / `declined` / `paid_claimed` / `paid_confirmed` / `played` / `not_played`), paid_confirmed_at (when the payment was confirmed: a `played` request was paid only if set) | Accept first, pay after |
| `tip` | id, performance_id (nullable), receiver_kind (`artist` / `venue_for_artist` / `venue`), artist_id (nullable), venue_id (nullable), amount, currency, amount_usd, amount_local, local_currency, fx_fetched_at, comment, contact, device_hash, status (`claimed` / `confirmed` / `rejected`), confirmed_by_account_id, show_publicly | A message without money is a tip row with amount 0 |
| `settlement` | id, performance_id, venue_id, artist_id, total_local, currency, status (`open` / `paid_out` / `confirmed` / `disputed`), paid_out_at, artist_confirmed_at, note | "Venue owes artist" ledger for `via_venue` shows |
| `review` | id, artist_id, performance_id, rating (1–5), text, author_kind (`listener` / `venue`), device_hash, hidden | Window: during show + 12 h |
| `booking_request` | id, artist_id, venue_id (nullable), venue_name, contact, starts_at, ends_at, message, device_hash, status (`new` / `accepted` / `declined` / `cancelled`), performance_id (the show added on accept) | From the venue booking page, no account |
| `event_request` | id, artist_id, event_type (`corporate` / `birthday` / `wedding` / `other`), starts_at, duration_min, city, place, guests, budget, currency, contact, message, device_hash, status (`new` / `accepted` / `declined` / `cancelled`) | Private events |
| `venue_invitation` | id, venue_id, artist_id, starts_at, ends_at, offered_amount, currency, message, status | From registered venues (v0.2) |
| `availability_slot` | id, artist_id, starts_at, ends_at, recurring_rule (RRULE, nullable) | Artist free slots |
| `learn_request` | id, venue_id, artist_id, spotify_urls (text[]), comment, status | v0.2 |
| `short_link` | code, target_kind (`artist_live` / `artist_profile` / `artist_venues` / `artist_event` / `venue_tip`), target_id, created_by; one code per (target_kind, target_id) | QR redirects; codes are 7 readable characters, never change |
| `action_log` | id, kind, device_hash, ip_hash, created_at | One row per anonymous write that passed Turnstile; the rate limits count these (hashes only) |
| `fx_rate` | currency, rate_type, rate_to_usd (units per USD), source, fetched_at | Daily cache; key (currency, rate_type, fetched_at) |

## Status machines (implemented in `lib/domain/`)

- `song_request`: `pending` → `accepted` | `declined`; `accepted` → `paid_claimed` → `paid_confirmed` → `played`; `accepted` → `played` (played before it was paid); `accepted` / `paid_confirmed` → `not_played` (show ended without playing it).
- `tip`: `claimed` → `confirmed` | `rejected`.
- `settlement`: `open` → `paid_out` → `confirmed`; `open` / `paid_out` → `disputed`; `disputed` → `paid_out` | `confirmed`.
- `performance`: `scheduled` → `live` → `ended`; `scheduled` → `cancelled`.
- `booking_request`, `event_request`, `venue_invitation`: `new` → `accepted` | `declined` | `cancelled`; `accepted` → `cancelled` (`lib/domain/inbox-request.ts`).
- `learn_request` (v0.2): `new` → `learning` → `learned`, or `declined`; the machine is written in v0.2.

## Access (Row Level Security)

- RLS is on for every table with **no policies** in v0.1, and `anon` / `authenticated` hold no privileges on base tables (`db/migrations/0002_access_surface.sql`). Owners read and write their own rows through server code, which checks ownership (artist via `artist.account_id`, venue via `venue.claimed_by_account_id`).
- Functions `postgres` creates later, in any schema, are not executable by `anon`, `authenticated` or PUBLIC by default (`0004_venue_visibility.sql`): a function a policy or Realtime Authorization calls needs an explicit `GRANT EXECUTE` in its migration.
- Public reads only through views: `public_artist`, `public_song` (no `lyrics_chords`), `public_performance`, `public_queue`, `public_reviews` (not hidden), `public_venue` (with `tip_page`: run by an admin with `venue_tips` on), `public_payout_methods` (enabled only), `public_vote_count` (votes per song of a public show; counts, never device hashes), `public_availability` (free slots: times only).
- Anonymous inserts (`vote`, `song_request`, `tip`, `review`, `booking_request`, `event_request`) happen only through route handlers using the service role after Turnstile + rate-limit checks; there is no direct anon insert policy.
- Listener `contact` and `comment` are readable only by the receiving artist or venue.
- `settlement` is readable and writable by its artist and its venue admin.
