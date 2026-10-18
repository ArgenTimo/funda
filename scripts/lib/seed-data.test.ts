import { describe, expect, it } from "vitest";

import { FALLBACK_ADMIN_EMAIL, FICTIONAL_VENUES, OWNER_ARTIST, PLACEHOLDER_SONGS, PRIVATE_LYRICS_MARKER } from "./seed-data";

describe("seed data", () => {
  it("is the owner artist from docs/08", () => {
    expect(OWNER_ARTIST.slug).toBe("tsimaphei");
    expect(OWNER_ARTIST.displayName).toBe("Tsimaphei Skarakhodau");
  });

  it("has 30 placeholder songs with unique titles and the private marker in every lyric", () => {
    expect(PLACEHOLDER_SONGS).toHaveLength(30);
    expect(new Set(PLACEHOLDER_SONGS.map((s) => s.title)).size).toBe(30);
    for (const song of PLACEHOLDER_SONGS) expect(song.lyricsChords).toContain(PRIVATE_LYRICS_MARKER);
  });

  it("has requestable and non-requestable songs, minimums in USD minor units", () => {
    expect(PLACEHOLDER_SONGS.some((s) => s.requestable)).toBe(true);
    expect(PLACEHOLDER_SONGS.some((s) => !s.requestable)).toBe(true);
    for (const song of PLACEHOLDER_SONGS) expect(Number.isInteger(song.minRequestAmountUsd)).toBe(true);
  });

  it("has three fictional venues in Salta with unique slugs", () => {
    expect(FICTIONAL_VENUES).toHaveLength(3);
    expect(new Set(FICTIONAL_VENUES.map((v) => v.slug)).size).toBe(3);
    for (const venue of FICTIONAL_VENUES) {
      expect(venue.city).toBe("Salta");
      // Roughly the city of Salta, so the v0.2 map centres on them.
      expect(venue.lat).toBeGreaterThan(-24.9);
      expect(venue.lat).toBeLessThan(-24.7);
      expect(venue.lng).toBeGreaterThan(-65.5);
      expect(venue.lng).toBeLessThan(-65.3);
    }
  });

  it("falls back to an email on a reserved domain", () => {
    expect(FALLBACK_ADMIN_EMAIL.endsWith(".example")).toBe(true);
  });
});
