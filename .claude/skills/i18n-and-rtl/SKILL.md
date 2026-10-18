---
name: i18n-and-rtl
description: >-
  Every user-facing string in Funda goes through next-intl with English keys and en.json as the
  master; 25 locales, four right-to-left; native language names and flags; how translations are
  generated and checked. ACTIVATE when adding or changing any text a person sees, a locale, a date,
  a number or a layout direction. Triggers on "translate", "locale", "message key", "RTL",
  "language switcher". MUST NOT put a user-facing literal in a component.
metadata:
  scope: project
  author: funda
user-invocable: true
disable-model-invocation: false
---

## Strings

- Every string a person sees is a key in `messages/en.json` first: `live.nowPlaying`,
  `case.sendButton`, `errors.rateLimited`. Keys are English, grouped by screen, never the English
  sentence itself.
- Server components: `getTranslations("live")`; client components: `useTranslations("live")`.
  ICU for plurals and variables (`{count, plural, one {# song} other {# songs}}`) — never string
  concatenation, which breaks word order in half the locales.
- Add the key to `es.json` by hand in the same commit (Spanish is reviewed by a person and is
  strict in the invariants check). The other 23 come from `pnpm i18n:translate`; until it runs they
  appear as parity warnings, not failures.
- API errors return message keys, never sentences.
- Add an ESLint rule against JSX string literals (`eslint-plugin-i18next` `no-literal-string`, or
  `react/jsx-no-literals`) in step 1, so the gate catches what review would miss.

## Locales and direction

- The 25 locales and the detection order are in `docs/06-i18n-and-theming.md`. One list in
  `lib/i18n/locales.ts` — code, direction, the flag asset — and nothing else enumerates locales.
- `ar`, `he`, `fa`, `ur` are right-to-left: `<html lang dir>` from that list, and **logical**
  Tailwind utilities everywhere (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`) — a
  `ml-` or `left-` in a component is a bug in four locales. Icons that point (arrows, "next") flip.
- Dates and times: `Intl.DateTimeFormat` with the locale and an explicit time zone — the venue's
  (`America/Argentina/Salta`), not the server's. Cloud Run runs in UTC.

## The language switcher

- Each language is shown in its own name and script — "Español", Russian in Cyrillic, Hebrew in
  Hebrew script. Those names live in `messages/_native-names.json` (a foreign-data file in the
  invariants configuration), not in code, because code is English-only — this skill included.
- Flags are SVG files in `public/flags/`, chosen by the owner: for `be` the white-red-white flag,
  for `ru` the white-blue-white flag. Recorded in docs/08 as the owner's decision; do not
  "correct" it.

## Checks

- `node .claude/hooks/lib/funda-invariants.mjs` — catalogue parity (strict for `es`) and
  English-only everywhere outside the catalogues.
- an e2e test opens the live page in `ar` and `he` and asserts `dir="rtl"`, and once in `es`
  asserts no raw key (`/\b[a-z]+\.[a-zA-Z]+\b/` in visible text) is rendered.
