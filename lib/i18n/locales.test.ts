import { describe, expect, it } from "vitest";

import nativeNames from "@/messages/_native-names.json";
import { allLocales, defaultLocale, directionOf, enabledLocales, isLocaleCode } from "./locales";

describe("locales", () => {
  it("lists the 25 locales of docs/06", () => {
    expect(allLocales).toHaveLength(25);
    expect(new Set(allLocales).size).toBe(25);
  });

  it("marks exactly ar, he, fa and ur as right-to-left", () => {
    const rtl = allLocales.filter((locale) => directionOf(locale) === "rtl").sort();
    expect(rtl).toEqual(["ar", "fa", "he", "ur"]);
  });

  it("serves en and es first, with en as the default", () => {
    expect([...enabledLocales]).toEqual(["en", "es"]);
    expect(enabledLocales).toContain(defaultLocale);
    for (const locale of enabledLocales) expect(isLocaleCode(locale)).toBe(true);
  });

  it("treats an unknown code as left-to-right and not a locale", () => {
    expect(isLocaleCode("xx")).toBe(false);
    expect(isLocaleCode("toString")).toBe(false);
    expect(directionOf("xx")).toBe("ltr");
  });

  it("has a native name for every locale", () => {
    for (const locale of allLocales) expect(nativeNames[locale]).toBeTruthy();
  });
});
