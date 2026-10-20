# 05 — Payments

In v0.1 the platform never moves money. It shows an amount and payout details, the listener transfers on their own, presses "I sent it", and the receiver confirms. Automatic payments through the Mercado Pago API come in v0.3.

## Virtual case (tips)

1. Listener picks an amount: presets in USD by default ($1 / $3 / $5) or a custom amount; currency can be switched.
2. Next to it: the equivalent in the payout method's currency at today's cached rate ("$3 ≈ 3,600 ARS").
3. Optional comment and contact (Instagram, WhatsApp, email). A message with amount 0 is allowed: it is the "write to the artist" channel.
4. Payout screen: Mercado Pago link (with the amount where the link type allows it), alias/CBU/CVU with a copy button, PayPal.me with amount, any other enabled method; the account holder's name when the artist gave one. With no enabled payout method, the virtual case and paid requests are not offered at all (no empty block, no error); votes still work.
5. "I sent it" → `tip.status = claimed`; listener sees a thank-you screen.
6. The receiver confirms or rejects between songs. Confirmed tips can be shown on the live page (with or without the amount — artist setting).

## Paid song request

Accept first, pay after — no refunds ever needed in v0.1.

1. Listener chooses a requestable song, sees the minimum amount, writes a comment.
2. Request appears in the artist's queue as `pending`. The artist accepts or declines between songs.
3. Accepted → listener sees "Accepted, you are #2" and the payout screen. Declined → "Not tonight", nothing was paid.
4. Listener presses "I sent it" → `paid_claimed`; artist confirms → `paid_confirmed`.
5. Played → listener sees "Your song is playing".

The listener's browser keeps the request id + token in local storage (wrapped in try/catch) to follow the status. If storage is unavailable, the status stays on screen until the page is closed (docs/08).

v0.3 option: pay-first with automatic refund on decline, and queue ordered by amount.

## Payout modes per show

| Mode | Listener sees | Who can confirm | Money ends up |
| --- | --- | --- | --- |
| `artist_direct` | Artist's payout methods | Artist | Artist's (or a friend's) account |
| `via_venue` | Venue's payout methods (docs/08) | The venue admin; the artist only when nobody runs the venue (docs/08) | Venue's account, then cash to the artist |

### Venue payout mode and settlement

Used when the artist has no account to receive money (for example, no local ID).

1. Artist sets `payout_mode = via_venue` for a show at a venue; the money goes to that show's own venue, never to another one (docs/08).
2. Tips and paid requests show the venue's payout methods with a "for the artist" note; `tip.receiver_kind = venue_for_artist`.
3. Each confirmed amount goes into the show's ledger: time, amount, currency, local equivalent at the moment of the claim.
4. On `endPerformance` a `settlement` is created with `status = open` and `total_local` = sum of confirmed `venue_for_artist` tips + `paid_confirmed` requests of the show.
5. Venue marks "paid out in cash" → `paid_out`; artist confirms → `confirmed`, or `disputed` with a note. Both sides keep the history.

Unregistered venue: the artist enters the venue's payout details as their own `payout_method` (labelled with the venue name) and keeps the ledger alone.

Requirement: the settlement total equals the sum of confirmed rows to the cent (unit-tested in `lib/domain/settlement.ts`).

### Venue's own tips

`/v/[slug]/tip` collects tips for the venue staff (`receiver_kind = venue`), works with no artists in the system. Confirmed by the venue admin on `/venue/tips`, where the venue also opens or closes the page. A venue nobody runs has no tip page (docs/08).

## Currency

- Preset buttons are defined in USD and converted for display; the listener may switch the entry currency.
- Stored per row: `amount`, `currency`, `amount_usd`, `amount_local` (local = payout method currency) using `fx_rate` at creation time.
- Rate source: a free FX API, official rate, refreshed daily (assumption, see decisions).

## Platform fee

- v0.1: 0% — the platform does not touch money.
- v0.3: a small fee on tips and requests processed through the platform, with a default-on listener option to cover the fee (pattern from Busk.co). Market reference points: buskers' platforms ~7%, booking marketplaces 8–15% on completed bookings.
- Venues: free; a subscription for the venue dashboard is possible later.

## v0.3 — Mercado Pago

- Checkout Pro preference per tip/request → redirect → `payment` webhook → automatic `confirmed`.
- Refunds API for declined pay-first requests.
- Access token in Secret Manager, never in the database in plain text.
