# 08 — Decisions and open questions

## Decisions

| Decision | Reason |
| --- | --- |
| Web only (PWA) for the MVP | No install from a QR; native apps only after validation |
| Listeners never register | Every extra step loses the person with a beer |
| Votes are advice; the artist always chooses | The UI never promises what will not happen |
| Paid request: artist accepts first, listener pays after | No refunds needed while payments are manual |
| No money through the platform in v0.1 | Owner has no local account; avoids payment licensing |
| Payout through a friend's Mercado Pago, fallback: through the venue with a cash settlement ledger | Owner has no local ID |
| Tip presets in USD, convertible | Tourists and locals both understand them |
| Lyrics and chords are private to the artist | Copyright: they are the artist's working notes, not public content |
| Modules toggle per account | Venues or artists can use one part without the rest |
| English-only repository | Owner's rule; also keeps the codebase tool-friendly |
| Next.js + Supabase on Cloud Run | Most predictable stack for Claude Code; free tiers |
| OpenStreetMap tiles instead of Google Maps | No keys, no billing |
| 25 locales, device language first | Owner's requirement |
| Artist catalog visible to registered venues only | Owner's decision; private clients reach artists via link or QR |
| No moderation in v0.1, LLM moderation later | Small scale at start; artist can hide reviews |
| Copyright fees for venues (SADAIC) ignored for now | Until it becomes a real issue |
| Realtime through Broadcast, not Postgres Changes, for public pages | Postgres Changes needs an `anon` policy on base tables and sends rows as stored; Broadcast payloads are built from public views |
| Device id = random first-party cookie, not FingerprintJS | No third-party script on the public page, nothing collected about the device, no licence question. Rate limits and unique constraints are the backstop |
| Drizzle connects as the database owner; authorization is in code | RLS protects the anonymous REST surface Supabase exposes; server queries check ownership explicitly |
| CI and deploy workflows ship with the repository | The first pipeline is reviewed by a human, not written by the session it verifies |
| Production changes only through the deploy workflow | Sessions work against the local stack; `prod-guard.sh` blocks hosted Supabase and `gcloud` |
| Development harness: ai-worker template adapted (`.claude/`, `.ai-worker/`) | Gates after every turn and every commit; see `.ai-worker/README.md` |
| 2026-10-18 — FX: keyless APIs; ARS from dolarapi.com, MEP rate by default; other currencies from a second keyless API; amounts shown with "≈"; `fx_rate` stores rate type and source. No `FX_API_KEY` | The official and MEP rates diverge; MEP is closer to what a visitor actually gets. Verify both APIs and the current official/MEP gap before step 5 |
| 2026-10-18 — Settlements: one ledger per currency per show | Payout methods can be in different currencies (ARS transfer, USD PayPal); totals stay exact to the cent |
| 2026-10-18 — Theme: cookie in step 1, `account.theme` from step 3 | Accounts do not exist before step 3 |
| 2026-10-18 — Step 1 ships a minimal e2e test (pages open in en/es, theme switch) and working `env:local`, `db:migrate`, `db:seed` on an empty schema | Playwright fails with zero tests; the CI e2e job calls those scripts |
| 2026-10-18 — Seed: artist "Tsimaphei Skarakhodau", slug `tsimaphei`; three fictional venues; admin email from `SEED_ADMIN_EMAIL` | Real venues are entered later through the admin; the owner's email stays out of the repository |
| 2026-10-18 — Auth: magic link only locally; Google sign-in configured in production in step 10 | Nothing to set up before the first steps |
| 2026-10-18 — Sentry and `SENTRY_DSN` added in step 10 | Not needed before production |
| 2026-10-18 — Supabase CLI is a pinned dev dependency (`pnpm exec supabase start`); no global install | One version for every machine; CI keeps its own `supabase/setup-cli` |
| 2026-10-18 — Toolchain pins: TypeScript 6.0, ESLint 9, Vitest 4 (not the newest majors) | typescript-eslint supports TypeScript < 6.1; the plugins in `eslint-config-next` do not list ESLint 10 yet; Vitest 5 needs Node 22 while the development machine runs Node 20 (CI runs 22). Revisit when those catch up |
| 2026-10-18 — `db/migrations/0000_baseline.sql` only comments the `public` schema | `drizzle-kit migrate` fails without a migration history; the CI e2e job runs `db:migrate` from step 1 |
| 2026-10-18 — Theme without a client script: the server writes `data-theme` from the cookie; `system` follows `prefers-color-scheme` in CSS | First paint has the right colours and no flash, with no inline script on public pages |
| 2026-10-18 — Translations through the Claude API (`@anthropic-ai/sdk`, dev dependency); `LLM_API_KEY` is an Anthropic key; model `claude-opus-5-5` unless `LLM_MODEL` says otherwise | Runs only on the developer machine; fills missing keys only, never overwrites a reviewed string; checks every ICU placeholder survived |
| 2026-10-18 — The language switcher shows native names without flags until step 10 | Only `en` and `es` are served before step 10; the flag assets arrive with the other 23 locales |
| 2026-10-18 — Spanish copy uses the Rioplatense voseo ("Escaneá") | The first audience is in Salta; the owner reviews `es.json` |
| 2026-10-18 — `agentRules: false` in `next.config.ts`; no `AGENTS.md` | `next dev` otherwise writes and re-adds its own agent instructions file; this repository keeps one, `CLAUDE.md` |
| 2026-10-18 — The seeded owner account has role `admin` and owns the artist `tsimaphei`; roles are single-valued, ownership comes from `artist.account_id` | The owner is both the admin and an artist; no second account needed |
| 2026-10-18 — Without `SEED_ADMIN_EMAIL` the seed uses `owner@funda.example`; a later seed with the variable set moves the artist to the real account | CI seeds without the owner's email; the owner's local database fixes itself on the next `pnpm db:seed` |
| 2026-10-18 — Status enums in Postgres are built from the machines in `lib/domain/`; inbox requests (`booking_request`, `event_request`, `venue_invitation`) share one machine | One list per status set (`closed-enum-sync`); docs/03 gave those three only the status names |
| 2026-10-18 — Every money row also keeps `local_currency` and `fx_fetched_at`; a song request keeps a hash of its status token, not the token | Local amounts are meaningless without their currency; history is never recomputed with today's rate; a leaked database does not hand out request tokens |
| 2026-10-18 — Public views use `security_barrier` and run with the owner's rights; base tables revoke all from `anon`/`authenticated`, also by default privileges for later tables | RLS with no policy already refuses rows; the revoke also hides the tables from the REST and GraphQL schemas |
| 2026-10-18 — The seed creates its Auth user through the GoTrue admin REST API, not supabase-js | supabase-js 2.118 refuses to load on Node 20 (no native WebSocket). Since step 3 pnpm runs everything on Node 22 (`.npmrc`), but the seed keeps the plain REST call |
| 2026-10-18 — The database enforces fairness and money rules too: one vote per song per device per show, one review per device per show (a listener review must carry a device), one live show per artist, one playing song per show, non-negative amounts, a tip's receiver ids, `restrict` on deleting a song, artist or venue that money rows point at | Route handlers check first, but a constraint holds under concurrency and against a bug |
| 2026-10-18 — Functions created later in `public` are not executable by `anon`/`authenticated` (default privileges, including PUBLIC's global default for the `postgres` role) | Nothing reaches `/rest/v1/rpc` unless a migration grants it on purpose |
| 2026-10-18 — `.npmrc` pins `use-node-version=22.23.3`: every pnpm script runs on Node 22 whatever the machine has | supabase-js 2.118 refuses Node 20; the owner's machine has Node 20 and CI runs 22 |
| 2026-10-18 — Sign-in is a magic link for existing accounts only (`shouldCreateUser: false`; local Auth has `enable_signup = false`); the answer is the same whether or not the email has an account | Artist self-signup is v0.2 and listeners never register; the form must not reveal who has an account. Hosted Auth gets the same settings in step 10 |
| 2026-10-18 — Dashboard fields are server-rendered; `ActionForm` (a small client wrapper) sends the FormData to the server action and shows a refusal without reloading, so what was typed stays. Without JavaScript the form posts and the server redirects with `?error=`. No client component reads song data | Losing pasted lyrics to a typo was the worst thing the step-3 walk found; the private lyrics still never appear in a bundle (the invariants check forbids them in client components outside stage mode) |
| 2026-10-18 — Server actions only resolve the session; `server/services/*` take `(db, actor, input)`, validate with zod and scope every query to the actor's rows. A foreign or malformed id is "not found" | Ownership can be tested directly against the database for every operation that takes an id (`e2e/dashboard/ownership.spec.ts`) |
| 2026-10-18 — The Auth session is refreshed in the proxy only on `/dashboard`, `/stage`, `/venue`, `/admin` | Public pages opened from a QR pay no round trip to the Auth server |
| 2026-10-18 — Photo and video are https links in step 3; uploads to Storage come later | Uploads need a bucket, policies and image handling; a link covers the first gig |
| 2026-10-18 — Times typed in the dashboard are Salta time (`America/Argentina/Salta`), stored as UTC | Every v0.1 venue is in Salta; venues get their own zone when they leave it |
| 2026-10-18 — Removing a song archives it (`song.archived_at`); availability is one-off or weekly (`FREQ=WEEKLY`) | Money rows reference songs; weekly covers the bar routine without an RRULE editor |
| 2026-10-18 — `account.locale` and `account.theme` are edited in Settings and become the `NEXT_LOCALE` and theme cookies there and at every sign-in | docs/06 puts the account's language first once signed in, without an Auth lookup on public pages |
| 2026-10-18 — Deleting a payout method, cancelling a show and deleting a slot take a second tap ("Tap again to …") | One tap on a phone is too easy to make by accident; without JavaScript the first tap acts |
| 2026-10-18 — The dashboard has no footer theme switch: the theme is chosen in Settings and stored on the account | Two switches disagreed with each other in the step-3 walk |
| 2026-10-18 — The dashboard menu hides sections whose modules are all off (payout methods: tips or requests; availability: booking; rates: profile, booking or events; repertoire: live, requests, booking or profile) and venue-only modules are not offered to artist accounts | CLAUDE.md rule 5: hide empty blocks |
| 2026-10-18 — Free slots are "every week on a weekday" or "once on a date", with a start and end time; an end before the start runs past midnight | The way bars think about nights; no calendar date to invent for a weekly slot |
| 2026-10-18 — Local Auth limits raised for the e2e suite (`email_sent`, `sign_in_sign_ups`, `token_verifications`); the one-link-per-second rule per address stays and the tests respect it | The local stack counts the mail catcher and 127.0.0.1 like production would |
| 2026-10-18 — (Superseded 2026-10-19 by the rate list.) The fixed fee is kept in every mode, but `public_artist` shows `bar_gig` only in fixed mode (`0007_public_rates_by_mode.sql`) | Switching to "for tips" and back loses nothing, and strangers see only what the artist chose |
| 2026-10-18 — Signing out ends only this device's session | A laptop sign-out must not end stage mode on the phone mid-show |
| 2026-10-18 — One known gap for step 4: when the proxy refreshes an expired session, the page rendered in that same request still sees the old cookie and refreshes again (works thanks to the refresh-token reuse window; one Auth check per request otherwise) | Fix with the stage-mode work, where sessions last a whole show |
| 2026-10-18 — One system font stack, no web font | Zero font bytes on public pages; covers every script of the 25 locales |
| 2026-10-19 — Owner: listeners never see rates. Bars see them only when the artist turns on "show my rates to bars": `public_artist.rates` is null otherwise (`0009_rates_list_for_bars.sql`); the booking page shows them, the profile and live pages never do | Owner's answer to the open question (replaces the 2026-10-18 assumption). The booking page is reachable by link, so "bars" means "whoever opens the bar page" until venue accounts exist (v0.2) |
| 2026-10-19 — Owner: rates are a free list, "from a thank-you to any amount": each line has its own label, kind (`thanks`, `tips`, `fixed`, `from`, `per_hour`, `per_set`), amount and currency; up to 20 lines and one note. The old fixed fields were converted into lines | Owner's answer to "are three formats enough". A line without an amount is only allowed for `thanks` and `tips` |
| 2026-10-19 — Owner: the listener page is as light, ergonomic and obvious as possible. Budget: the framework baseline plus at most 30 kB gzip of the page's own code, one main action per screen; the gate is the throttled 3-second test (step 5) | Owner's answer to the JavaScript-budget question; the 130 kB figure in the protected `mobile-first-public-pages` skill cannot be met by Next.js 16 itself and is left for the owner to edit |
| 2026-10-19 — Owner: connecting payout details must be easy for any artist, including a friend's account; no enabled method means no tip option for listeners. A payout method has an optional account holder (`holder_name`), an optional name (empty = named by its type), and its value is checked: CBU/CVU by the two BCRA check digits, aliases by format, Mercado Pago and PayPal links completed to https | A mistyped CBU sends a listener's money nowhere; a listener paying into a friend's account should not be surprised by the name the bank shows |
| 2026-10-19 — Stage feed by authenticated polling (a server action every 5 s while the screen is visible), not a private Realtime channel | Realtime Authorization needs RLS policies on `realtime.messages`, and this project keeps every authorization in code with no policies; a 5 s delay between songs is invisible to the artist |
| 2026-10-19 — Public updates go out through the Realtime REST broadcast endpoint, sent by the server with the service role key after each change a listener can see; a failed send is logged, never shown to the artist | No socket on the server; the live page's 15 s polling covers a lost message |
| 2026-10-19 — The queue is ordered with buttons (play next, up, down, take out), not drag and drop | One thumb between songs on a phone stand; no drag library on the stage screen |
| 2026-10-19 — A show's queue starts as the whole repertoire in its own order; a song taken out is `skipped` and can be put back; an accepted request joins the end of the queue | The artist decides the order (docs/01); nothing reorders by votes or money |
| 2026-10-19 — Ending a show: the song playing counts as played, pending requests are declined, accepted and paid-confirmed ones become `not_played`; payment and tip claims still waiting stay in the feed of the next stage session | Accept first, pay after: nobody who was not accepted is asked for money; claims are still the artist's to confirm |
| 2026-10-19 — A scheduled show can be started from 12 hours before to 24 hours after its time (starting early moves `starts_at` to now); "Start now" creates a show with an optional venue and no map position (the map is v0.2) | A gig starts when it starts; street positions come with the map |
| 2026-10-19 — Stage mode needs JavaScript (timer, auto-scroll, one-tap Next); the start forms work without it. The screen asks the browser to stay awake (Wake Lock) where supported | The artist's own phone on a stand; a screen going dark mid-song is the worst failure |
| 2026-10-19 — Stage text reaches the browser through a provider on the stage page only (`SCOPED_CLIENT_NAMESPACES`), never through the root layout | Listener pages keep only the theme and footer strings in their payload |
| 2026-10-19 — The 2026-10-18 gap is closed: the proxy refreshes the session before routing, so the page rendered for the same request sees the renewed cookie (`withFreshSession`, unit-tested) | Sessions last a whole show on the stage |
| 2026-10-19 — "Through the venue" always means the venue of that show (`payout_venue_id` = the show's `venue_id`); a show without a venue can only use the artist's own details | An artist must not be able to send listeners' money to a bar they are not playing at (security review of step 4) |
| 2026-10-19 — A request whose song was played becomes `played` even before it was paid (`accepted` → `played`, added to the machine); paying later for a played song finishes it as `played`; an accepted request taken out of the queue or skipped becomes `not_played` at once, so its listener stops being asked to pay | The queue item is the truth of what was played; a listener must not be asked to pay for a song that will not come |
| 2026-10-19 — An accepted request waits after the requests already waiting and ahead of the setlist; the stage shows a request's dedication and amount in the queue and while it plays; declining a request or rejecting a tip takes a second tap; money in Spanish is written the Argentine way ("$ 5.000", no cents on a whole amount) | Step-4 walk: someone who asked should not wait behind the whole set; the artist says "this one is for María" from the screen |
| 2026-10-19 — FX checked before step 5: dolarapi.com at 2026-10-18 20:57 UTC gave oficial 1535, MEP ("bolsa") 1542.5 selling (+0.5 %), blue 1555; open.er-api.com (keyless, from exchangerate-api.com) gave ARS 1514.57. ARS uses dolarapi `/v1/dolares/bolsa` `venta` (`rate_type = mep`); the rest open.er-api.com (`market`). The seed writes these values so a fresh database and CI need no network; real ones replace them after a day | The gap is small today but has been large; MEP stays the default |
| 2026-10-19 — The live page listens to Broadcast through a 2 kB websocket client written against the Realtime protocol (`lib/realtime/listen.ts`), not supabase-js; while not joined it polls `GET /api/p/{id}/state` every 15 s | supabase-js would add about 30 kB to the one page with a budget |
| 2026-10-19 — Turnstile loads on the listener's first tap (`appearance: interaction-only`) and each action takes a fresh token | No third-party script with the page; the widget shows only if Cloudflare asks for an interaction |
| 2026-10-19 — The tip row is written at "I sent it" (docs/05 step 5), not when the amount is chosen; the payout details are in the page already. A tip's local currency is the first payout method's currency; peso presets are the dollar presets at today's rate rounded to whole hundreds | Three taps, no typing; nothing is recorded for a listener who changes their mind |
| 2026-10-19 — Rate limits per hour: votes 60 per device and 600 per IP; tips 10 per device and 60 per IP; counted in `action_log` (salted hashes only), written once Turnstile has passed | docs/02 limits; a bar shares one IP, so IP limits are loose |
| 2026-10-19 — `public_vote_count` (0012) gives the public state its vote counts; the live page sorts the vote list by them and says "the artist decides what comes next" | Votes are advice (docs/01 fairness rules); counts only, never a device hash |
| 2026-10-19 — Live page weight measured by the throttled test: interactive after about 1.4 s on 1.6 Mbps / 150 ms; 172 kB of scripts transferred, of which about 11 kB are the page's own islands | Within the owner's budget (framework + at most 30 kB) |

## Open questions

- [ ] Friend's agreement to receive money and, later, to give API access to their Mercado Pago account.
- [ ] Final product name and domain.
- [ ] Business card design (QR + contacts + one-line description) — designed separately.
- [ ] 30–60 s live video for the booking page needs to be recorded.
- [ ] Spotify playlist import for the repertoire (deferred; 30 songs entered by hand).
- [ ] Language flags: keep the owner's choice or switch to names only if users object.

Append new decisions here with a date when the docs do not cover a case.
