# 02 — Architecture

One TypeScript repository: a Next.js app talks to Supabase for data, auth, realtime and files. In v0.1 money never passes through the platform.

```
 Venue (booking page)   Artist (stage, dashboard)   Listener (QR, no account)
          \                    |                         |        \
           \                   |                         |         `--> Mercado Pago link / alias / PayPal
            v                  v                         v              (transfer goes directly to the
          +-----------------------------------------------+              artist or to the venue)
          |        Next.js on Cloud Run                    |---> Cloudflare Turnstile
          |  SSR pages, route handlers, server actions     |---> FX rates API (cached daily)
          +-----------------------------------------------+
                               |
          +-----------------------------------------------+
          | Supabase: Postgres + RLS | Auth | Realtime | Storage |
          +-----------------------------------------------+
```

Realtime pushes song changes and new events straight to listeners' and the artist's browsers.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Next.js App Router, TypeScript strict, Server Actions + Route Handlers | One repo, SSR for fast first load from a QR, PWA |
| UI | Tailwind CSS + shadcn/ui | Accessible components, light/dark themes |
| Database | Supabase Postgres + Drizzle ORM | Migrations in code, types from schema |
| Auth | Supabase Auth: email magic link + Google | Only artists, venues, admin |
| Realtime | Supabase Realtime **Broadcast**, sent by the server after each change | Now playing and event feed without a custom socket server; payloads are built from public views, so a private column cannot ride along |
| Files | Supabase Storage | Photos, covers, preview videos |
| Map | MapLibre GL + OpenFreeMap (OSM) tiles | Free, no Google keys (v0.2) |
| i18n | next-intl | Locale routing, ICU plurals, RTL |
| QR and printables | `qrcode`, `@react-pdf/renderer` | Server-side PNG/SVG and print-ready PDF |
| Abuse protection | Cloudflare Turnstile (invisible, loaded on first tap) + a random first-party device cookie | Anonymous votes, requests, reviews. No fingerprinting library: nothing third-party on the public page, nothing collected about the device |
| FX rates | Keyless APIs, cached once a day in `fx_rate`: dolarapi.com for ARS (MEP rate by default), a second keyless API for other currencies | USD presets shown in local currency, always marked "≈" |
| Tests | Vitest + Playwright | Domain logic unit tests, e2e for main flows |
| Errors | Sentry free tier | Frontend and server errors |

## Folder layout

```
app/[locale]/(public)/a/[slug]/...      public artist pages (profile, live, venues, event)
app/[locale]/(public)/v/[slug]/tip      standalone venue tip page
app/[locale]/(auth)/stage               stage mode
app/[locale]/(auth)/dashboard/...       artist dashboard
app/[locale]/(auth)/venue/...           venue dashboard (v0.2)
app/[locale]/(auth)/admin/...           admin
app/api/...                             public route handlers
app/q/[code]/route.ts                   short QR redirects
server/actions/...                      authenticated server actions (thin: session, then a service)
server/services/...                     the work behind them: (db, actor, input), ownership checked here
db/schema/...                           Drizzle tables, enums, views
lib/domain/...                          pure domain logic + unit tests
lib/...                                 shared helpers (fx, device hash, rate limit, modules)
components/...                          UI
messages/*.json                         translations (en.json is the master)
scripts/...                             seed, i18n translate/check
e2e/...                                 Playwright tests
```

## Who can reach the data

- Server code reads and writes through Drizzle as the database owner: **RLS does not apply**, so every server action checks ownership in code.
- The browser uses supabase-js only for the Auth session and Realtime. Base tables have RLS enabled and no `anon` policy; `public_*` views are the anonymous read surface.
- Details and tests: the `supabase-access` skill.

## Environments and deployment

| Environment | Where | Purpose |
| --- | --- | --- |
| local | `pnpm exec supabase start` (Docker) + `pnpm env:local` + `pnpm db:migrate` + `pnpm dev` | Development and tests. `pnpm env:local` writes `.env.local` from `supabase status` |
| prod | Cloud Run `southamerica-east1` + Supabase São Paulo | Closest regions to Salta |

- CI/CD: `.github/workflows/ci.yml` (every pull request: lint, typecheck, invariants, unit, build, e2e against a local Supabase in the runner) and `.github/workflows/deploy.yml` (push to `main`: migrations, image, Cloud Run). Both ship with the repository; changing them takes a session started with `AI_WORKER_MODE=ci-bootstrap`.
- Production changes only through `deploy.yml`. Hosted Supabase and `gcloud` commands are blocked in sessions (`prod-guard.sh`).
- Secrets: Google Secret Manager for runtime values (database URL, Supabase service role, Turnstile secret, device-hash salt; later the Mercado Pago token); GitHub Actions secrets for the migration step. The LLM key for translations stays on the developer machine.
- Domain: any registrar, DNS on Cloudflare; Cloud Run managed certificate.
- Instances: min 0 outside shows; allow setting min 1 during shows to avoid cold starts (1–3 s).
- Free-tier risk: inactive free Supabase projects may be paused; a daily health-check request prevents it. Verify the current Supabase terms before launch.

## Realtime

- Live page subscribes to the Broadcast channel `performance:<id>`; the server sends to it after `nextSong`, a reorder, an accepted request or a public tip, with a payload built from the public views. Fallback polling every 15 s.
- Not Postgres Changes for public pages: that would need an `anon` select policy on base tables and sends rows as stored.
- Stage mode gets new tips, claims, requests and reviews by polling an authenticated server action every 5 s (docs/08, 2026-10-19). The server sends to the public channel through the Realtime REST broadcast endpoint with the service role key.
- `nextSong` runs in one transaction: current item → `played`, next → `playing`, `performance.current_song_id` updated.

## Abuse protection and privacy

- `device_hash` = SHA-256(random device id from an `httpOnly` first-party cookie + `DEVICE_HASH_SALT`); the raw id is never stored.
- Rate limits count recent rows in Postgres (Cloud Run runs several instances; memory is not shared).
- Limits: 1 vote per song per show per device; 1 review per show per device; max 3 requests per hour per device; max 10 tip claims per hour per device; plus IP rate limits.
- Listener contact is visible only to the receiving artist or venue.
- Every public POST requires a Turnstile token.
