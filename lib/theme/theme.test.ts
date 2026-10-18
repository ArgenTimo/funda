import { describe, expect, it } from "vitest";

import { parseTheme, themeCookie, themes } from "./theme";

describe("parseTheme", () => {
  it("accepts the three themes", () => {
    for (const theme of themes) expect(parseTheme(theme)).toBe(theme);
  });

  it("falls back to system for a missing or foreign value", () => {
    expect(parseTheme(undefined)).toBe("system");
    expect(parseTheme(null)).toBe("system");
    expect(parseTheme("")).toBe("system");
    expect(parseTheme("DARK")).toBe("system");
    expect(parseTheme("dark; Path=/")).toBe("system");
  });
});

describe("themeCookie", () => {
  it("is a site-wide, year-long, lax cookie", () => {
    expect(themeCookie("dark")).toBe("theme=dark; Path=/; Max-Age=31536000; SameSite=Lax");
  });
});
