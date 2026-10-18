---
name: money-and-status-machines
description: >-
  How Funda stores and shows money (integer minor units, currency, FX snapshot, settlement totals)
  and moves statuses (requests, tips, settlements, performances) — pure functions in lib/domain
  with exhaustive tests. ACTIVATE when touching an amount, a currency, an exchange rate, a status
  field or a transition. Triggers on "amount", "currency", "tip", "settlement", "status",
  "transition". MUST NOT store money as a float or change a status outside lib/domain.
metadata:
  scope: project
  author: funda
user-invocable: true
disable-model-invocation: false
---

## Money

- **Integer minor units, always** (`bigint`/`integer` columns, `number` in TypeScript only while
  safely below 2^53). Not every currency has two decimals: the exponent comes from one table in
  `lib/domain/currency.ts` (ISO 4217 minor units — USD 2, ARS 2, CLP 0, JPY 0, …), never assumed.
- **Store what was entered and what it was worth then**: `amount` + `currency` as the listener
  entered them, plus `amount_usd` and `amount_local` computed at creation from the `fx_rate` row in
  force, and the rate's `fetched_at`. History is never recomputed with today's rate.
- **Display** with `Intl.NumberFormat(locale, { style: "currency", currency })` from minor units
  converted once, in one function. No hand-built "$" strings; the locale decides the symbol and
  the separators ("$ 3.600,00" in es-AR).
- **Conversion** rounds once, at the end, half away from zero, in one function with tests at the
  boundaries (0, 1 minor unit, the largest preset, a zero-exponent currency).
- **Settlement totals** are a sum of confirmed rows in local minor units, computed by one pure
  function and checked by a test that builds random sets of confirmed and unconfirmed rows and
  compares with a straightforward sum — "equals to the cent" is an acceptance criterion.
- FX rates: fetched once a day into `fx_rate`. If the fetch fails, the last rate stays in force and
  its age is shown to the artist, never a silent zero (`absent-versus-unavailable`, parked).

## Status machines

The four machines are in `docs/03-data-model.md`. Each is one module in `lib/domain/`:

```ts
// lib/domain/song-request.ts
export const transitions = {
  pending: ["accepted", "declined"],
  accepted: ["paid_claimed", "not_played"],
  paid_claimed: ["paid_confirmed"],
  paid_confirmed: ["played", "not_played"],
  declined: [], played: [], not_played: [],
} as const satisfies Record<RequestStatus, readonly RequestStatus[]>;

export function transition(from: RequestStatus, to: RequestStatus): RequestStatus { /* throws on illegal */ }
```

- The database enum, the TypeScript union, the `transitions` table and the message keys for each
  status are four copies of one set: `closed-enum-sync` applies to every change.
- Writes go through the transition function inside the server action:
  `update … set status = $to where id = $id and status = $from` — the `where status = $from` makes a
  concurrent double-click a no-op instead of a double transition. Check the affected row count.
- Tests: every allowed transition succeeds, every other pair throws (generate the pairs from the
  table, do not list them by hand), and the request path from `pending` to `played` runs end to end.

## The artist decides

A request is `accepted` by the artist before the listener is shown how to pay; a declined request
never asks for money. Nothing in the code moves a request forward on its own — no timer, no vote
count. A request still `accepted` or `paid_confirmed` when the show ends becomes `not_played`, and
the artist sees it in the settlement view.
