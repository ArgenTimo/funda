// What `pnpm db:seed` puts in a local database (docs/07 step 2, docs/08 2026-10-18): the owner as an
// artist, 30 placeholder songs and three fictional venues in Salta. Labels are English placeholders;
// the owner replaces them through the dashboard and the admin.

import type { ArtistRates } from "@/db/schema/people";

export const OWNER_ARTIST = {
  slug: "tsimaphei",
  displayName: "Tsimaphei Skarakhodau",
  tagline: "Millennial depressive rock in a bass-baritone",
  bio: "Placeholder bio: solo singer-guitarist in Salta.",
  kind: "both" as const,
  termsText: "I play for the love of it; food, drinks and tips are welcome.",
  rates: {
    items: [
      { id: "6f1c2a4e-0b7d-4c1e-9a3f-2d5b8e7c1a01", label: "Bar night (placeholder)", kind: "tips" },
      { id: "6f1c2a4e-0b7d-4c1e-9a3f-2d5b8e7c1a02", label: "Private event (placeholder)", kind: "per_hour", amount: 8000, currency: "USD" },
    ],
    note: "Placeholder rates",
  } satisfies ArtistRates,
};

/** Appears in every placeholder song's private lyrics so tests can prove it never leaks. */
export const PRIVATE_LYRICS_MARKER = "funda-private-lyrics-marker";

const KEYS = ["Am", "Em", "Dm", "C", "G", "D"];

export const PLACEHOLDER_SONGS = Array.from({ length: 30 }, (_, i) => {
  const n = String(i + 1).padStart(2, "0");
  return {
    title: `Placeholder Song ${n}`,
    originalArtist: "Placeholder Artist",
    key: KEYS[i % KEYS.length]!,
    durationSec: 180 + ((i * 17) % 120),
    lyricsChords: `[${KEYS[i % KEYS.length]}] Placeholder lyrics for song ${n}. ${PRIVATE_LYRICS_MARKER}`,
    // Every third song is not requestable, so request flows can tell the two apart.
    requestable: i % 3 !== 2,
    minRequestAmountUsd: 300,
    sort: i + 1,
  };
});

export const FICTIONAL_VENUES = [
  { slug: "sample-bar-north", name: "Sample Bar North", lat: -24.7821, lng: -65.4232, address: "Placeholder street 100" },
  { slug: "sample-bar-centre", name: "Sample Bar Centre", lat: -24.7889, lng: -65.4106, address: "Placeholder street 200" },
  { slug: "sample-patio-south", name: "Sample Patio South", lat: -24.7959, lng: -65.4007, address: "Placeholder street 300" },
].map((venue) => ({ ...venue, city: "Salta", country: "AR", hasLiveMusic: true }));

export const PLACEHOLDER_PAYOUT_METHOD = {
  type: "mp_link" as const,
  label: "Mercado Pago (placeholder)",
  value: "https://link.mercadopago.com.ar/placeholder",
  currency: "ARS",
};

/**
 * A venue admin running the first fictional venue, so a show "through the venue" can be tried end
 * to end locally (docs/05). A reserved domain: the magic link lands only in the local mail catcher.
 */
export const SAMPLE_VENUE_ADMIN = {
  email: "venue@funda.example",
  venueSlug: "sample-bar-north",
  payoutMethod: { type: "alias_cvu" as const, label: "", value: "sample.bar.north", holderName: "Sample Bar North", currency: "ARS" },
};

/** Used when SEED_ADMIN_EMAIL is not set (CI); a reserved domain that can never receive mail. */
export const FALLBACK_ADMIN_EMAIL = "owner@funda.example";

/**
 * Exchange rates written by the seed so a fresh database (and CI) needs no network; the app fetches
 * real ones once these are a day old. Values as published on 2026-10-18 (docs/08).
 */
export const SEED_FX_RATES = [
  { currency: "ARS", rateType: "mep", rate: "1542.50000000", source: "seed" },
  { currency: "BRL", rateType: "market", rate: "5.07254300", source: "seed" },
  { currency: "CLP", rateType: "market", rate: "981.66643800", source: "seed" },
  { currency: "EUR", rateType: "market", rate: "0.89086100", source: "seed" },
  { currency: "UYU", rateType: "market", rate: "40.17070600", source: "seed" },
  { currency: "MXN", rateType: "market", rate: "18.45706900", source: "seed" },
] as const;
