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

## Open questions

- [ ] Friend's agreement to receive money and, later, to give API access to their Mercado Pago account.
- [ ] Are the three rate formats enough: fixed amount, "from X per hour", "for tips"/"free"?
- [ ] Final product name and domain.
- [ ] Business card design (QR + contacts + one-line description) — designed separately.
- [ ] 30–60 s live video for the booking page needs to be recorded.
- [ ] Spotify playlist import for the repertoire (deferred; 30 songs entered by hand).
- [ ] Language flags: keep the owner's choice or switch to names only if users object.

Append new decisions here with a date when the docs do not cover a case.
