---
name: mobile-first-public-pages
description: >-
  The performance budget and rules for every page a stranger opens from a QR code — live page,
  profile, booking page, venue tip page: server-rendered, little JavaScript, nothing heavy until
  tapped, checked by a throttled mobile test. ACTIVATE when adding or changing a public page, its
  client components or its dependencies. Triggers on "live page", "public page", "slow", "bundle",
  "QR". MUST NOT import a map, PDF or chart library into a public route.
metadata:
  scope: project
  author: funda
user-invocable: true
disable-model-invocation: false
---

## Who opens these pages

Someone at a bar table, one hand on a drink, mid-range Android, bar Wi-Fi or weak 4G, screen
brightness down. The page has about five seconds to show the one thing to do. Target in
`docs/07-build-plan.md`: interactive in under 3 seconds on mobile data.

## Rules

- **Server components by default.** A public page is HTML from the server with its data in it.
  Client components are small islands: the case form, the vote buttons, the realtime subscriber.
- **Budget**: the First Load JS that `pnpm build` prints for `/[locale]/a/[slug]/live` stays under
  130 kB. Record the number in the pull request when a step changes it; a growth over 10 kB needs a
  reason in the description.
- **Nothing heavy on a public route**: no MapLibre, no `@react-pdf/renderer`, no chart library, no
  date library (use `Intl`), no animation library. The map is its own route (v0.2); PDFs are made
  on the server in the dashboard.
- **Third-party scripts load on intent**: Turnstile loads when the listener first taps an action,
  not with the page. No analytics script in v0.1.
- **Images**: `next/image` with explicit `sizes`, AVIF/WebP, the artist photo under ~80 kB at phone
  width, `priority` only on the one image above the fold.
- **Fonts**: one family, `next/font`, `display: swap`, Latin plus the scripts of the active locale
  only.
- **The first screen**, without scrolling: now playing (or the empty state), and the case button.
  Everything else is below it.
- **Thumb-sized**: tap targets at least 44 × 44 px, body text at least 16 px, contrast that holds
  in dark mode in a dark room.
- **Offline-tolerant**: if the realtime socket fails, the page polls; if a POST fails, the button
  says so in the listener's language and can be pressed again without double-charging
  (`idempotent-external-effects`, parked).

## The check

An e2e test (`e2e/perf/live-page.spec.ts`) that:

1. emulates a phone (`devices["Pixel 7"]`) and throttles the network through CDP
   (`Network.emulateNetworkConditions`: ~1.6 Mbps down, ~750 kbps up, 150 ms latency);
2. opens the live page of the seeded artist with a show in progress;
3. measures from navigation start until the case button is visible and enabled;
4. asserts under 3000 ms.

A local machine is faster than a real phone, so this is a tripwire for regressions, not proof of
the target — say so in reports, and list "a real phone on bar Wi-Fi" under not verified.
