# 04 — Routes and API

All pages live under a locale prefix (`/es/...`, `/en/...`). Public pages are server-rendered and minimal in weight.

## Pages

| Route | Who | Module | Content |
| --- | --- | --- | --- |
| `/a/[slug]` | Everyone | `artist_profile` | Profile: promo, socials, schedule, reviews, "Invite to your event" (while `events` is on; no rates: listeners never see them) |
| `/a/[slug]/live` | Listener | `live` (+ `tips`, `requests`) | Now playing, queue, virtual case, votes, requests, review, about. Empty state when no show |
| `/a/[slug]/venues` | Venue | `booking` | Booking page: video, top songs, terms, rates (only when shown to bars), free slots, request form |
| `/a/[slug]/event` | Anyone | `events` | Private event request form |
| `/v/[slug]/tip` | Listener | `venue_tips` | Standalone venue tip page, no artists required; only for a venue someone runs (docs/08) |
| `/stage` | Artist | `live` | Stage mode |
| `/dashboard/*` | Artist | — | Profile, rates, repertoire, payout methods, schedule, inbox, settlements, QR and printables, modules |
| `/venue/*` | Venue admin | `venue_calendar`, `venue_tips` | Calendar, artist catalog, invitations, settlements, tip QR (v0.2). v0.1: `/venue` (claims to check for artists, settlements to pay out), `/venue/tips` (open the tip page, its tip stand QR while it is open, staff tips to check) and `/venue/payouts`, for an account the admin created (docs/08) |
| `/map` | Everyone | `map` | Map (v0.2) |
| `/admin` | Admin | — | Venues on the map, hide content |
| `/q/[code]` | Everyone | — | Short QR redirect: 302, `no-store`, to the internal page without a locale (the middleware adds it); unknown codes reach the localized not-found page |

## Public route handlers (no auth)

Every POST requires `turnstileToken` and a device id; the server computes `device_hash` and applies rate limits.

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| POST | `/api/p/[performanceId]/vote` | songId | Vote recorded or `already_voted` |
| POST | `/api/p/[performanceId]/request` | songId, amount, currency, comment?, contact? | `song_request` in `pending`; returns request id + status token |
| GET | `/api/request/[id]?token=` | — | Request status for the listener's device |
| POST | `/api/request/[id]/paid` | token | `paid_claimed` |
| POST | `/api/tip` | artistSlug or venueSlug, amount, currency, comment?, contact? | `{ ok }`: a `tip` in `claimed`, for the show playing now if any (artist), or for the venue's staff (venue, no show). The payout details are already in the page (artist's or venue's depending on `payout_mode`) |
| POST | `/api/review` | performanceId, rating, text? | Accepted or `window_closed` |
| POST | `/api/booking-request` | artistSlug, venueName, contact, date, from, to?, message? (local time in Salta; "21:00"–"02:00" is one night) | `{ ok }`: a `booking_request` in `new` |
| POST | `/api/event-request` | artistSlug, eventType, date, time, durationMin, city, place?, guests?, budget? (minor units), currency (with a budget), contact, message? | `{ ok }`: an `event_request` in `new` |
| GET | `/api/p/[performanceId]/state` | — | The show's public state (the Broadcast payload): the live page's polling fallback |
| GET | `/api/fx?to=ARS` | — | Cached rate (not built: the live page gets its rates in the HTML) |

## Server actions (auth, owner checks)

Artist:
`startPerformance`, `endPerformance`, `nextSong`, `skipSong`, `reorderQueue` (up, down, play next), `removeFromQueue`, `addToQueue`, `acceptRequest`, `declineRequest`, `confirmRequestPayment`, `markRequestPlayed` (done by `nextSong`), `confirmTip`, `rejectTip`, `refreshStage` (the stage feed poll), `hideReview`, `respondBookingRequest`, `respondEventRequest`, `setPayoutMode`, `confirmSettlement`, `disputeSettlement`, `saveSettings` (language, theme and module flags), CRUD for `artist`, `song`, `payout_method`, `availability_slot`, `performance`, `artist_venue_note`.

Venue admin:
`claimVenue`, `confirmTipForArtist`, `markSettlementPaidOut`, `disputeSettlement`, CRUD for `venue`, `payout_method` (venue), invitations and learn requests (v0.2).

Admin:
`createVenue`, `updateVenue`, `hideReview`, `disableAccount`.

## Realtime channels

- `performance:{id}` — public: `current_song_id`, status, queue (from public views). Consumers: live page, stage mode.
- Artist and payout venue only — new tips, requests, reviews, claims: authenticated polling of `refreshStage` every 5 s (chosen in build step 4, docs/08).
- Payloads on the public channel are built from the public views only.
