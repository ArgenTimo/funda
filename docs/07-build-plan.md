# 07 — Build plan (v0.1)

Each step is one task for Claude Code with its own tests, one branch and one draft pull request
(`funda-workflow` skill). Finish a step with the local gate and the e2e suite green, the reviewer
and owner-proxy run, the quick CI job green on the draft, and a report to the owner. The owner
presses Ready (which runs the full CI, end-to-end included), merges when it is green, and the next
step starts.

**Milestone "first gig"**: steps 1–6 and 9. That is enough to stand on a stage with a QR code and
hand a bar owner a card. Steps 7, 8 and 10 can follow the first performances.

## Step 0 — the owner prepares the machine (no code)

Done by the owner, once, with the instructions in `README.md`:

1. Install the tools (`bash .ai-worker/tools/check-harness.sh` lists what is missing).
2. Create an empty GitHub repository, push this starter to it.
3. Start one session with `AI_WORKER_MODE=bootstrap` and ask Claude Code to run `project-bootstrap`:
   it records the repository in the profile and checks the harness.

## Steps

1. **Scaffold** — Next.js + TypeScript strict + Tailwind + shadcn/ui + next-intl (`en`, `es` first) +
   Supabase local + Drizzle; theme switcher; ESLint with a no-JSX-literal-strings rule. The scripts
   `CLAUDE.md` lists must all exist and work, including `env:local`, `dev:lan` and
   `check:invariants`. `.env.example` lists every variable with no values. At least one real unit
   test (Vitest exits non-zero when it finds none). CI (`ci.yml`) already ships: this step makes it
   green, and that is part of its acceptance.
2. **Schema and access** — all v0.1 tables, enums and `public_*` views from `03-data-model.md`; RLS
   on every table with no `anon` policy; `account.modules`; seed: the owner artist, 30 placeholder
   songs, 3 venues in Salta. Unit tests for the status machines in `lib/domain/`; the access tests
   from the `supabase-access` skill.
3. **Auth and artist dashboard** — magic link + Google; profile, rates, repertoire (lyrics and
   chords), payout methods, schedule, availability, module toggles.
4. **Stage mode** — start/end show, payout mode per show, queue with reorder, Next/Skip, full-screen
   lyrics and chords with scroll and timer, event feed with accept/decline/confirm.
5. **Live page** — now playing and queue over Broadcast with polling fallback; virtual case with
   presets, currency, FX equivalent, comment and contact, payout screen and "I sent it"; votes; paid
   requests (accept → pay); review; "Invite to your event" link; the anonymous-action pipeline
   (Turnstile, device cookie, rate limits); empty state without a show; the mobile budget test.
6. **Public profile** — `/a/[slug]` with schedule, reviews, socials (no rates: bars see them on the booking page, docs/08).
7. **Booking page and private events** — `/a/[slug]/venues` with request form; `/a/[slug]/event`
   form; artist inbox for both.
8. **Venue payout mode and settlements** — `via_venue` flow, settlement creation on show end, mark
   paid out / confirm / dispute; minimal venue signup; standalone venue tip page `/v/[slug]/tip`.
9. **QR and printables** — `short_link` + `/q/[code]` (internal targets only); QR generation; PDF
   templates: stage card, venue business card, listener card, street sign, venue tip stand.
10. **Locales, RTL, production** — generate the other 23 locales, RTL check, Dockerfile, first run
    of `deploy.yml` (the owner creates the Supabase project, the Google Cloud project and the
    secrets — the step's report lists exactly which), domain, Sentry, health check.

## Acceptance criteria for v0.1

- [ ] Scanning the stage QR on another phone opens the live page in under 3 s on mobile data
      (the throttled e2e test is the tripwire; a real phone in a bar is the proof).
- [ ] Pressing Next in stage mode updates the listener page in under 2 s.
- [ ] A listener tips in 3 taps with 0 text fields (preset amount).
- [ ] A paid request goes `pending` → `accepted` → `paid_claimed` → `paid_confirmed` → `played`; a
      declined request never asks for money.
- [ ] Lyrics and chords appear in no public response, page or realtime payload (e2e test, plus the
      invariants check on every commit).
- [ ] A second vote from the same device for the same song is not counted.
- [ ] The venue booking page opens from the business card QR and accepts a request without an account.
- [ ] The event form creates an `event_request` visible in the artist inbox.
- [ ] In `via_venue` mode the settlement total equals the confirmed amounts to the cent; the venue
      can mark paid out and the artist can confirm.
- [ ] The venue tip page works for a venue with no artists.
- [ ] Each page renders with any module of its neighbours turned off.
- [ ] Language switching works; `ar` and `he` render right-to-left.
- [ ] Printable PDFs download from the dashboard.
- [ ] CI, end-to-end included, is green on the pull request of every step before it is merged.
