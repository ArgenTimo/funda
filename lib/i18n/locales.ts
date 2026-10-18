// The one list of locales (docs/06-i18n-and-theming.md). Nothing else in the codebase enumerates them.

export type Direction = "ltr" | "rtl";

const DIRECTIONS = {
  en: "ltr",
  es: "ltr",
  pt: "ltr",
  fr: "ltr",
  de: "ltr",
  it: "ltr",
  nl: "ltr",
  "zh-Hans": "ltr",
  ja: "ltr",
  ko: "ltr",
  hi: "ltr",
  bn: "ltr",
  ur: "rtl",
  ar: "rtl",
  fa: "rtl",
  he: "rtl",
  tr: "ltr",
  id: "ltr",
  vi: "ltr",
  th: "ltr",
  sw: "ltr",
  ru: "ltr",
  be: "ltr",
  uk: "ltr",
  pl: "ltr",
} as const satisfies Record<string, Direction>;

export type LocaleCode = keyof typeof DIRECTIONS;

export const allLocales = Object.keys(DIRECTIONS) as LocaleCode[];

// Locales the router serves. Build step 10 enables the rest once their catalogues are generated.
export const enabledLocales = ["en", "es"] as const satisfies readonly LocaleCode[];

export type AppLocale = (typeof enabledLocales)[number];

export const defaultLocale: AppLocale = "en";

export function isLocaleCode(value: string): value is LocaleCode {
  return Object.hasOwn(DIRECTIONS, value);
}

export function directionOf(locale: string): Direction {
  return isLocaleCode(locale) ? DIRECTIONS[locale] : "ltr";
}
