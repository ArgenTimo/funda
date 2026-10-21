// Short QR links (docs/01 "QR codes and where they lead"): a printed code is /q/{code}, and the
// redirect decides where it goes, so a card never needs reprinting. Codes are random, short enough
// to type from a photo of a card, and avoid characters that read alike (0/o, 1/l/i).

import type { Module } from "@/lib/modules";

export const shortLinkTargets = ["artist_live", "artist_profile", "artist_venues", "artist_event", "venue_tip"] as const;

export type ShortLinkTarget = (typeof shortLinkTargets)[number];

export type ArtistShortLinkTarget = Exclude<ShortLinkTarget, "venue_tip">;

export const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const CODE_LENGTH = 7;

const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** A new code from random bytes (one byte per character; the slight bias does not matter here). */
export function newCode(randomBytes: (n: number) => Uint8Array): string {
  return Array.from(randomBytes(CODE_LENGTH), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** The code as stored, or null when it cannot be one. Typed codes arrive in any case. */
export function parseCode(raw: string): string | null {
  const code = raw.trim().toLowerCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/** The module an artist's link needs: no card leads to a page that is turned off. */
export const ARTIST_TARGET_MODULE: Record<ArtistShortLinkTarget, Module> = {
  artist_live: "live",
  artist_profile: "artist_profile",
  artist_venues: "booking",
  artist_event: "events",
};

/** The page a link opens, without the locale: the locale middleware picks the listener's language. */
export function targetPath(kind: ShortLinkTarget, slug: string): string {
  switch (kind) {
    case "artist_live":
      return `/a/${slug}/live`;
    case "artist_profile":
      return `/a/${slug}`;
    case "artist_venues":
      return `/a/${slug}/venues`;
    case "artist_event":
      return `/a/${slug}/event`;
    case "venue_tip":
      return `/v/${slug}/tip`;
  }
}
