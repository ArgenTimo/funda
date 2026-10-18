// `pnpm i18n:translate [locale ...]` — fill missing keys of each catalogue from en.json with the
// Claude API. Never overwrites an existing translation (es.json is reviewed by a person). Runs on the
// developer machine only; needs LLM_API_KEY in .env.local.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";

import { allLocales, isLocaleCode } from "../lib/i18n/locales";
import { flatten, samePlaceholders, unflatten, type Catalog } from "./lib/catalog";
import { loadLocalEnv, requireEnv } from "./lib/load-env";

loadLocalEnv();
const apiKey = requireEnv("LLM_API_KEY", "Add an Anthropic API key to .env.local to generate translations.");
const model = process.env.LLM_MODEL || "claude-opus-5-5";
const client = new Anthropic({ apiKey });

const DIR = "messages";
const master = flatten(JSON.parse(readFileSync(`${DIR}/en.json`, "utf8")) as Catalog);
const nativeNames = JSON.parse(readFileSync(`${DIR}/_native-names.json`, "utf8")) as Record<string, string>;

const requested = process.argv.slice(2);
for (const arg of requested) {
  if (!isLocaleCode(arg)) {
    console.error(`Unknown locale: ${arg}`);
    process.exit(1);
  }
}
const targets = (requested.length > 0 ? requested : allLocales).filter((locale) => locale !== "en");

async function translate(locale: string, entries: Map<string, string>): Promise<Map<string, string>> {
  const keys = [...entries.keys()];
  const schema = {
    type: "object",
    properties: Object.fromEntries(keys.map((key) => [key, { type: "string" }])),
    required: keys,
    additionalProperties: false,
  };
  const response = await client.messages.create({
    model,
    max_tokens: 16000,
    system:
      "You translate the user interface of Funda, a web app for live music in bars and on the street: " +
      "listeners scan a QR code at the stage, see what is playing, vote, request songs and tip the artist. " +
      "Translate each value; keep the keys. Keep ICU placeholders such as {name} and plural/select syntax " +
      "exactly, translating only the human words inside them. Keep the product name Funda untranslated. " +
      "Write short, friendly, informal UI text.",
    messages: [
      {
        role: "user",
        content: `Target language: ${nativeNames[locale] ?? locale} (${locale}).\n\n${JSON.stringify(Object.fromEntries(entries), null, 2)}`,
      },
    ],
    output_config: { format: { type: "json_schema", schema } },
  });
  if (response.stop_reason !== "end_turn") throw new Error(`${locale}: the model stopped with ${response.stop_reason}`);
  const text = response.content.find((block) => block.type === "text")?.text ?? "";
  const parsed = JSON.parse(text) as Record<string, unknown>;

  const result = new Map<string, string>();
  for (const key of keys) {
    const value = parsed[key];
    if (typeof value !== "string" || !samePlaceholders(entries.get(key)!, value)) {
      throw new Error(`${locale}: bad translation for ${key}`);
    }
    result.set(key, value);
  }
  return result;
}

for (const locale of targets) {
  const file = `${DIR}/${locale}.json`;
  const existing = existsSync(file) ? flatten(JSON.parse(readFileSync(file, "utf8")) as Catalog) : new Map<string, string>();
  const missing = new Map([...master].filter(([key]) => !existing.has(key)));
  if (missing.size === 0) {
    console.log(`${locale}: complete`);
    continue;
  }
  const translated = await translate(locale, missing);
  const merged = new Map([...existing, ...translated]);
  writeFileSync(file, `${JSON.stringify(unflatten(merged, [...master.keys()]), null, 2)}\n`);
  console.log(`${locale}: ${translated.size} key(s) added`);
}
