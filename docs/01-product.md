# 01 — Product design

## Purpose

Funda makes playing live in bars and on the street easier and more rewarding for every side:

- the listener reacts to the show in two taps, without an account;
- the artist gets attention, contact with the audience, bookings and tips;
- the venue gets live music with less coordination than WhatsApp.

The first user is the owner: a solo singer-guitarist in Salta, Argentina, playing English-language millennial depressive rock in a bass-baritone (Depeche Mode, Kaleo, Danny Worsnop range), about 30 songs. He plays for the joy of it; food, drinks and money are welcome but optional. He has no own equipment and plays on the venue's gear. The product is built for him first, but the data model is multi-artist from day one.

Platform: web only (installable PWA). Native apps only after the idea is validated.

## Roles

| Role | Who | Access | Main need |
| --- | --- | --- | --- |
| Listener | Person at a table with a beer, tourist in a park | QR or link, no account | Understand the page in 5 seconds; tip or vote in 2 taps |
| Artist (bar) | Solo artist or band playing in venues | Account | Stage mode, promo profile, rates, schedule, incoming requests |
| Artist (street) | Musician in a park or square, no schedule | Account | "I'm playing here until 20:00" marker and tips |
| Venue | Owner or manager of a bar | Booking page without account; venue dashboard with account | Evaluate an artist fast, book a slot, run the venue's live calendar, own tip QR |
| Admin | The owner | Account with `admin` role | Place venues on the map, hide abusive content |

## Modules — every part works on its own

Nobody has to use the whole product.

| Partial use | Who | Modules on | Not needed |
| --- | --- | --- | --- |
| Tip QR on the venue stage | Venue | `venue_tips` | Artists, schedule, booking |
| Profile and rates only | Artist | `artist_profile` (+ `booking`, `events`) | Live mode, tips, map |
| Virtual case on the street | Street artist | `artist_profile`, `tips` | Venues, booking, repertoire |
| Live page only | Artist | `live`, `requests`, `tips` | Booking, map |
| Live-music calendar only | Venue | `venue_calendar` | Tips through Funda |
| Full cycle | Owner | all | — |

Rule: each module is a flag in `account.modules`; each public page renders with any subset of modules and hides empty blocks.

## QR codes and where they lead

| QR | Printed on | Opens |
| --- | --- | --- |
| Stage QR | Stand-up card at the stage | Artist live page |
| Venue card QR | Business card handed to bars | Booking page for venues |
| Listener card QR | Small card for the audience | Artist public profile |
| Street sign QR | Sign next to the street artist | Artist live page |
| Venue tip QR | Venue's own stand | Venue tip page |

All QR codes encode short stable links (`/q/{code}`) that redirect, so the destination can change without reprinting.

## Screens

### Listener — live page (`/{locale}/a/{slug}/live`)

One scrolling screen, no install, no login:

1. **Now playing** — song title and original artist, large. Below, the next 2–3 songs in the queue. Updates in realtime.
2. **Virtual case** — the main button. Three preset amounts (default currency USD) plus custom amount, currency switch, optional comment and contact. Then payout details (see `05-payments.md`) and an "I sent it" button.
3. **Vote** — repertoire list; tap "I want this". Shows which songs are popular tonight.
4. **Request a song** — choose from requestable songs, see the minimum amount, add a comment ("for Maria"). The artist accepts first, then the listener pays.
5. **Review** — 1–5 stars and text, accepted during the show and 12 hours after.
6. **About the artist** — photo, socials, upcoming schedule, and **"Invite to your event"**: corporate party, birthday, wedding, other. Form without account: event type, date and time, duration, city and place, guests, budget, contact, message. Rates are not shown here: listeners never see them.

No live show → "Not playing right now", next scheduled show, virtual case still available.

### Artist — stage mode (`/{locale}/stage`)

Phone on a stand, hands on the guitar; built for one big tap between songs.

- Current song: lyrics and chords full screen, manual scroll or auto-scroll, approximate duration and a timer.
- Big **Next** button: the next queue item becomes current; listeners see it within 2 seconds.
- Queue: setlist + accepted requests + vote counts; drag to reorder. The artist always picks.
- Event feed: tips, requests, reviews. Accept/decline requests, confirm/reject tip claims.
- Start/End show buttons: switch live mode and the map marker.
- Payout mode for this show: own details or "through the venue".

### Artist — dashboard (`/{locale}/dashboard`)

- Profile: photo, bio, one-line genre, socials, video, accent color.
- Rates: a free list the artist writes — what for ("Bar night", "Wedding"), how ("for a thank-you", "for tips", a fixed amount, "from X", per hour, per set), amount and currency per line — plus one note. Listeners never see rates; the toggle "show my rates to bars" puts them on the booking page and, in v0.2, in the registered-venue catalogue.
- Repertoire: title, original artist, key, duration, lyrics and chords (private), Spotify link, requestable flag, minimum request amount.
- Schedule: venue shows and street shows; availability slots.
- Inbox: booking requests, event requests, venue invitations, learn requests, reviews.
- Payout methods: Mercado Pago link, alias/CBU/CVU (checked like a bank checks it), PayPal.me, other; an optional account holder for an account that is not the artist's own (a friend's, a venue's). Without an enabled method, listeners get no tip option.
- Settlements: per-show ledgers with venues.
- QR and printables: stage card, venue business card, listener card, street sign (PDF).

### Venue — booking page (`/{locale}/a/{slug}/venues`)

Target: convince a bar owner in 30 seconds, no account.

- 30–60 s live video, genre and language in one line, 5–10 strongest songs.
- Terms: "I play for the love of it; food, drinks and tips are welcome."
- Rates only if the artist chose to show them to bars, free slots, request form (date, time, venue name, WhatsApp/contact, message).
- Reviews from venues and listeners.

### Venue — dashboard (`/{locale}/venue`, account required)

Must be more convenient than WhatsApp.

- Live-music calendar of the venue: all its artists, exact times, statuses.
- Artist catalog of the city with filters (genre, language, rates); message an artist or send an invitation for a date.
- Booking: pick an artist's free slot or request any time, the artist confirms.
- Learn requests: send Spotify links of songs the venue would like.
- Venue tip QR (shared by staff), independent from artists.
- Settlements: confirm tips received on behalf of artists and mark cash payouts.
- Optional later: pay artists through Funda.

### Street artist

- "I'm playing here" — map marker from geolocation with an end time; disappears automatically.
- Same live page and case as bar artists; printable street sign with QR.

### Map (`/{locale}/map`, v0.2)

| Layer | Who sees it | Content | Source |
| --- | --- | --- | --- |
| Playing now | Everyone | Pulsing markers for live shows and street artists | Start show, street check-in |
| Today and soon | Everyone | Scheduled shows with time and artist | Schedules |
| Live-music places | Everyone | Venues that host live music | Admin, later venues themselves |
| My venues | Artist | Per venue: not visited, card given, requested, played | Artist notes + bookings |

OpenStreetMap-based; default center: Salta. A venue can exist unclaimed and be claimed later by its owner.

## Fairness rules

- Votes are advice. The UI never promises the winner plays next ("The crowd wants", "Popular tonight").
- An accepted paid request is a promise for that night. Not paying before acceptance means no refunds are ever needed in v0.1.
- Tips are unconditional gifts and do not affect the queue.
- One vote per song per device per show; one review per device per show; review window: during the show and 12 hours after.
- Venue reviews are marked separately from listener reviews.
- Moderation: none in v0.1 beyond the artist hiding a review; LLM moderation in v0.3.

## Releases

| Release | Scope | Move on when |
| --- | --- | --- |
| v0.1 — First gig | Profile with rates, live page, now playing + queue, virtual case (own or venue details), votes and requests, reviews, stage mode with lyrics and chords, booking page + event request form, settlements for venue payout mode, schedule, 25 locales, themes, QR and printable cards, standalone venue tip page | After the first shows with the QR |
| v0.2 — Venues and city | Map, street check-in, venue dashboard, calendar and booking, artist catalog with rates and invitations, learn requests, artist self-signup, song battle | When venues ask for the dashboard |
| v0.3 — Money and scale | Mercado Pago Checkout API with webhooks, pay-first requests with refunds, platform fee, venue → artist payments, LLM moderation, notifications, native apps if growth justifies | — |
