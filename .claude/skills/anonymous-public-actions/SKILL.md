---
name: anonymous-public-actions
description: >-
  The one pipeline every anonymous listener action goes through — vote, tip claim, song request,
  review, booking and event request: validate, Turnstile, device id, rate limit, write. ACTIVATE
  when adding or changing a route under app/api/ or any form a listener or a bar can submit
  without an account. Triggers on "vote", "tip", "request a song", "review", "turnstile", "rate
  limit". MUST NOT accept an anonymous write that skipped a stage.
metadata:
  scope: project
  author: funda
user-invocable: true
disable-model-invocation: false
---

## Why one pipeline

Listeners never register, so every public endpoint is writable by anyone with the URL — which is
printed on a card on a bar table. A stage skipped in one handler is the hole; the same five stages
in the same order everywhere is what makes them reviewable.

## The stages, in order

```ts
// app/api/p/[performanceId]/vote/route.ts — the shape every public handler follows
export async function POST(req: Request, ctx: Ctx) {
  const input = await parse(req, VoteInput);            // 1. validate (zod), reject unknown fields
  await verifyTurnstile(input.turnstileToken, req);     // 2. human check
  const device = await deviceIdFrom(req);               // 3. device id (cookie), hashed
  await enforceLimit("vote", device, req);              // 4. rate limit
  return Response.json(await castVote(input, device));  // 5. domain function writes, in lib/domain or server/
}
```

Put stages 1–4 in one helper (`lib/public-action.ts`) and test the helper once, thoroughly; each
handler then tests only its own domain behaviour.

1. **Validate** at the edge (`input-validation-boundary`): ids as UUIDs, amounts as positive
   integers in minor units with a sane maximum, text with a length limit, currency from the
   supported list. Reject, do not trim silently.
2. **Turnstile**: verify the token server-side against Cloudflare's siteverify endpoint with
   `TURNSTILE_SECRET_KEY`. Load the widget lazily on the first interaction, never in the initial
   page load (`mobile-first-public-pages`). Locally and in CI use Cloudflare's published test keys
   (an always-pass and an always-fail pair — take the exact values from Cloudflare's Turnstile
   testing documentation, and put them in `.env.example` as the defaults).
3. **Device id**: a random UUID in a first-party, `httpOnly`, `SameSite=Lax`, one-year cookie, set
   on first visit. Stored only as `sha256(id + DEVICE_HASH_SALT)`. This replaces the FingerprintJS
   idea in docs/02: a random cookie needs no third-party script, collects nothing about the
   device, and carries no licence question. Clearing cookies gives a new device — the rate limit and
   the unique constraints below are the backstop, not the device id.
4. **Rate limit**: count recent rows instead of a separate store, because Cloud Run runs several
   instances and memory is not shared — e.g. tip claims by this device hash in the last hour from
   `tip`. Per-IP limits on top (from `x-forwarded-for` as Cloud Run sets it). Limits are in
   docs/02-architecture.md; a hit returns 429 with a message key the page translates.
5. **Write** through a domain function, inside a transaction where two rows change. Uniqueness that
   matters is a database constraint (`unique (performance_id, song_id, device_hash)` on `vote`),
   not a check-then-insert.

## What the response carries

Only what the page needs to render the next state, from public views. Never another listener's
contact or comment, never internal ids beyond the one the caller sent, never `lyrics_chords`.
Errors are message keys (`errors.rateLimited`), translated by the page — no English sentences in
API responses.

## Tests

- each stage rejects on its own: bad input → 400, failing Turnstile (always-fail key) → 403,
  limit exceeded → 429 — with the helper's tests, once;
- per handler: the happy path, the duplicate (second vote from the same device is not counted),
  and that the response contains nothing private.
