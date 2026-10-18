// `pnpm i18n:check` — every catalogue in messages/ carries exactly the keys of en.json (docs/06),
// every enabled locale has a catalogue, and every locale has a native name.
import { existsSync, readdirSync, readFileSync } from "node:fs";

import { allLocales, enabledLocales } from "../lib/i18n/locales";
import { compareKeys, type Catalog } from "./lib/catalog";

const DIR = "messages";
const read = (file: string) => JSON.parse(readFileSync(`${DIR}/${file}`, "utf8")) as Catalog;

const master = read("en.json");
const problems: string[] = [];

for (const file of readdirSync(DIR).filter((f) => f.endsWith(".json") && !f.startsWith("_") && f !== "en.json")) {
  const { missing, extra } = compareKeys(master, read(file));
  for (const key of missing) problems.push(`${file}: missing ${key}`);
  for (const key of extra) problems.push(`${file}: not in en.json: ${key}`);
}

for (const locale of enabledLocales) {
  if (!existsSync(`${DIR}/${locale}.json`)) problems.push(`${locale}: enabled but ${DIR}/${locale}.json does not exist`);
}

const nativeNames = read("_native-names.json");
for (const locale of allLocales) {
  if (typeof nativeNames[locale] !== "string") problems.push(`_native-names.json: no name for ${locale}`);
}

if (problems.length > 0) {
  console.error(`i18n:check failed:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("i18n:check: catalogues match en.json.");
