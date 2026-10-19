# Progress log

One row per finished (or blocked) step or backlog item, newest last. Written by Claude Code at the
end of each task (`owner-report` skill); `session-start.sh` prints the last row at the start of
every session.

| Date (UTC) | Item | Name | Outcome | Pull request | What is true now |
|---|---|---|---|---|---|
| 2026-10-18 | starter | starter repository | done | — | Docs, harness and CI workflows in place; no application code yet; step 0 (owner setup) is next |
| 2026-10-18 | step 1 | scaffold | done | #1 | Next.js 16 + next-intl (en, es) + theme cookie + local Supabase/Drizzle; every CLAUDE.md script works; 25 unit and 9 e2e tests; JS budget open in docs/08 |
| 2026-10-18 | step 2 | schema and access | done | #2 | 20 tables with RLS and no policies; 7 public views; DB-enforced fairness and money rules; seed: tsimaphei, 30 songs, 3 venues; 155 unit and 26 e2e tests |
| 2026-10-18 | step 3 | auth and artist dashboard | done | #3 | Magic-link sign-in for existing accounts; dashboard: profile, rates, repertoire with private lyrics, payouts, schedule, availability, settings; ownership tested for every id; 201 unit and 50 e2e tests |
| 2026-10-18 | bootstrap | project profile | done | #4 | Repository recorded (ArgenTimo/funda); input hash set; coverage command removed (no @vitest/coverage-v8); test roots corrected; every toolchain command ran green, e2e 50 passed |
| 2026-10-19 | backlog 1 | rates for bars, payout details | done | #5 | Rates are a free list (thank-you to per set, any currency) shown only when the artist shows them to bars; payout details checked (CBU/CVU check digits, alias, Mercado Pago and PayPal hosts) with an optional account holder; 216 unit and 54 e2e tests |
| 2026-10-19 | step 4 | stage mode | done | #6 | Start/end a show, payout mode tied to the show's venue, the queue (play next, up, down, take out, put back), Next/Skip in one transaction, lyrics full screen with timer, font size and auto-scroll, the feed by 5 s polling, public state broadcast from public views; 229 unit and 71 e2e tests |
| 2026-10-19 | step 5a | live page: show, case, votes | done | #7 | `/a/[slug]/live`: now playing and up next over Broadcast with 15 s polling, the virtual case (USD/peso presets with ≈, payout details with copy/open, holder, I sent it), votes once per device, the anonymous pipeline (Turnstile, device cookie, limits in action_log), daily FX cache; interactive in ~1.3 s throttled; a tap before the page is ready is kept; 252 unit and 79 e2e tests |
| 2026-10-19 | step 5b | requests and reviews | done | #8 | Request a song from the live page (minimum in local currency, dedication), status by device token with place in the queue, pay only after acceptance, "I sent it", follows to played; reviews during the show and 12 h after, once per device; round-2 advisories of 5a, review and whole-gig walk fixes; 261 unit and 87 e2e tests |
| 2026-10-19 | step 6 | public profile | done | #9 | `/a/[slug]`: photo, name, genre line, bio, live video link, socials as safe links only, upcoming shows (playing now first, with a link to the live page), reviews with average; no rates or terms; 404 with the module off; the live page links back; the dashboard lists the public pages; readable in ~0.25 s throttled; a dead photo address shows the initial; 266 unit and 93 e2e tests |
