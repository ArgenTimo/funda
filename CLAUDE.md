# CLAUDE.md — Funda

You are building Funda, a web app for live music in bars and on the street. The owner is a backend
engineer and the artist the product is built for; in this repository he writes no code and does not
review it line by line — he delegated implementation and ordinary technical choices to you. Read
`docs/` before changing behaviour; the docs are the source of truth. If code and docs disagree,
stop and ask, or update the docs in the same change.

## Non-negotiables

1. **English only in the repository.** Code, identifiers, comments, commit messages, PR
   descriptions, docs, translation keys, seed data labels. User-facing text lives only in
   `messages/*.json`; native language names in `messages/_native-names.json`.
2. **Listeners never register.** Every listener action works anonymously, protected by Turnstile,
   a hashed random device cookie and rate limits.
3. **Lyrics and chords are private.** `song.lyrics_chords` never appears in a public page, public
   API response, public view or realtime payload. Keep the e2e test that proves it.
4. **The platform does not move money in v0.1.** It shows payout details, records claims ("I sent
   it") and confirmations. No card data, no payment SDK until v0.3.
5. **Modular by default.** Every module (`artist_profile`, `live`, `tips`, `requests`, `booking`,
   `events`, `venue_tips`, `venue_calendar`, `map`) is a flag in `account.modules`. Every page
   renders correctly with neighbouring modules off: hide empty blocks, never error.
6. **Mobile first, slow network first.** Public pages are server-rendered and light; the listener
   page is interactive in under 3 s on mobile data.
7. **Artist decides.** Votes are advice. A paid request is accepted by the artist before the
   listener pays.

Rules 1, 3 and 4 (plus secret exposure, catalogue parity and frozen migrations) are checked
mechanically on every turn and every commit — the `funda-invariants` skill maps each rule to its
check.

## Stack

- Next.js (App Router) + TypeScript strict, React Server Components by default
- Tailwind CSS + shadcn/ui, light/dark/system theme; logical utilities only (RTL)
- Supabase: Postgres with RLS, Auth (magic link + Google), Realtime Broadcast, Storage
- Drizzle ORM + drizzle-kit migrations in `db/migrations/`; policies, views and grants in custom SQL
  migrations. Drizzle runs as the database owner: authorization is in code
- next-intl, 25 locales, RTL for `ar`, `he`, `fa`, `ur`
- MapLibre GL + OpenFreeMap tiles (v0.2, never on public live pages)
- `qrcode`, `@react-pdf/renderer` (dashboard only)
- Cloudflare Turnstile; a random first-party device cookie (no fingerprinting library)
- Vitest (unit, beside the code as `*.test.ts`), Playwright (`e2e/`)
- Docker on Google Cloud Run (`southamerica-east1`), Supabase in São Paulo
- pnpm, with the `packageManager` field set in `package.json` (CI reads it)

## Folder layout — where things go

| Concern | Lives in |
|---|---|
| pages | `app/[locale]/(public)/...` for anonymous pages, `app/[locale]/(auth)/...` for signed-in ones |
| anonymous writes (the public pipeline) | `app/api/...` route handlers |
| authenticated writes | `server/actions/...` |
| tables, enums | `db/schema/...`; migrations `db/migrations/` |
| domain rules (queue order, status machines, money, settlement totals) | `lib/domain/` — pure functions with unit tests |
| shared helpers (fx, device id, rate limits, modules, public-action pipeline) | `lib/...` |
| UI | `components/...`; stage-only UI in `components/stage/` |
| translations | `messages/<locale>.json`, master `en.json` |
| scripts | `scripts/` — seed, env:local, i18n translate/check |
| end-to-end tests | `e2e/` |

## Commands (build step 1 creates them; the gates already expect them)

- `pnpm dev` — run locally; `pnpm dev:lan` — the same, reachable from a phone on the same Wi-Fi
  (prints the address)
- `pnpm env:local` — write `.env.local` from `supabase status` (you never open that file)
- `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:seed` — migrations and seed (owner artist, 30
  placeholder songs, 3 venues in Salta). The db scripts read `.env.local`
- `pnpm test` / `pnpm test:e2e` — Vitest / Playwright
- `pnpm lint` / `pnpm typecheck` / `pnpm build`
- `pnpm check:invariants` — `node .claude/hooks/lib/funda-invariants.mjs --all`
- `pnpm i18n:check` — catalogue parity; `pnpm i18n:translate` — generate missing locales from
  `en.json` via `LLM_API_KEY`

## Working in this repository

A development harness is installed (`.claude/`, `.ai-worker/`); `.ai-worker/README.md` explains
it. What it means for you, day to day:

- **Start every task with the `funda-workflow` skill** and end it with `owner-report`. A "ticket"
  in any skill or agent means a step of `docs/07-build-plan.md` or a row of `docs/10-backlog.md`;
  "the human reviewer" is the owner reading the draft pull request.
- **Talk to the owner in Russian** (`supplied.owner.report_language`). Everything you write into the
  repository is English.
- **Gates run without you asking.** After every turn: lint, typecheck (blocking), unit tests and the
  invariants; on every commit: secrets, invariants, commit message (conventional, English). A red
  gate is the work that is left, not a reason to summarise.
- **One branch per step, draft pull request, the owner merges.** Never commit on `main`, never
  un-draft, never merge.
- **Production is not yours.** Local Supabase only; hosted Supabase, `gcloud` and `drizzle-kit push`
  are blocked. Production changes through `.github/workflows/deploy.yml` after a merge.
- **Protected, on purpose:** `.claude/settings.json`, `.claude/hooks/**`, `.ai-worker/**`,
  `.github/workflows/**`, `.env*` (except `.env.example`). If one of them is wrong, say so in the
  report; the owner changes it.
- **Subagents:** `reviewer` on every diff, `owner-proxy` on every step that changes a page, `arbiter`
  for a technical fork the docs do not settle, `test-author`, `explorer`, `dependency-auditor` as
  needed.
- **Ask before** adding an external service or anything paid. For other gaps in the docs, choose
  the simplest option that keeps modules independent, record it in
  `docs/08-decisions-and-open-questions.md`, and continue.
