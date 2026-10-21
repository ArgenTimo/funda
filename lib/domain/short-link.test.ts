import { describe, expect, it } from "vitest";

import { CODE_ALPHABET, CODE_LENGTH, newCode, parseCode, shortLinkTargets, targetPath } from "./short-link";

describe("newCode", () => {
  it("makes a code of the fixed length from the readable alphabet", () => {
    const code = newCode((n) => Uint8Array.from({ length: n }, (_, i) => i * 37));
    expect(code).toHaveLength(CODE_LENGTH);
    for (const ch of code) expect(CODE_ALPHABET).toContain(ch);
  });

  it("never uses characters that read alike", () => {
    const code = newCode((n) => Uint8Array.from({ length: n }, (_, i) => 255 - i));
    expect(code).not.toMatch(/[01ilo]/);
  });

  it("is a code parseCode accepts", () => {
    const code = newCode((n) => crypto.getRandomValues(new Uint8Array(n)));
    expect(parseCode(code)).toBe(code);
  });
});

describe("parseCode", () => {
  it("accepts a typed code in capitals or with spaces around it", () => {
    expect(parseCode(" AB3CD4E ")).toBe("ab3cd4e");
  });

  it("refuses wrong lengths, look-alike characters and anything else", () => {
    for (const raw of ["", "ab3cd4", "ab3cd4ef", "ab3cd4o", "ab3cd41", "ab3-d4e", "../../x", "ab3cd4e/"]) {
      expect(parseCode(raw)).toBeNull();
    }
  });
});

describe("targetPath", () => {
  it("sends every kind to its page", () => {
    expect(targetPath("artist_live", "tim")).toBe("/a/tim/live");
    expect(targetPath("artist_profile", "tim")).toBe("/a/tim");
    expect(targetPath("artist_venues", "tim")).toBe("/a/tim/venues");
    expect(targetPath("artist_event", "tim")).toBe("/a/tim/event");
    expect(targetPath("venue_tip", "la-casona")).toBe("/v/la-casona/tip");
  });

  it("covers every kind the database knows", () => {
    for (const kind of shortLinkTargets) expect(targetPath(kind, "x")).toMatch(/^\/[av]\/x/);
  });
});
