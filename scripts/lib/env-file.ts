// Pure helpers behind `pnpm env:local`: parse `supabase status -o env`, merge it into an existing
// .env.local without dropping the developer's own values, and serialize the result.

import { parseEnv as parseEnvText } from "node:util";

export type EnvMap = Map<string, string>;

/** Parse env-file text exactly as Node's own loader (process.loadEnvFile) reads it. */
export function parseEnv(text: string): EnvMap {
  return new Map(Object.entries(parseEnvText(text)).map(([key, value]) => [key, value ?? ""]));
}

// Quotes that both parseEnv and Node's process.loadEnvFile strip without unescaping anything.
const QUOTES = ['"', "'", "`"];

function quote(key: string, value: string): string {
  if (!/[\s#"'`]/.test(value)) return value;
  if (value.includes("\n")) throw new Error(`${key}: a multi-line value cannot be written to an env file`);
  const mark = QUOTES.find((q) => !value.includes(q));
  if (!mark) throw new Error(`${key}: the value contains every quote character`);
  return `${mark}${value}${mark}`;
}

export function serializeEnv(env: EnvMap): string {
  const lines = [...env].map(([key, value]) => `${key}=${quote(key, value)}`);
  return `${lines.join("\n")}\n`;
}

// Cloudflare's published Turnstile test keys: always pass, never a real secret.
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const TURNSTILE_TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";

/** Supabase CLI output names, newest first, for each variable the app reads. */
const FROM_STATUS: Record<string, string[]> = {
  NEXT_PUBLIC_SUPABASE_URL: ["API_URL"],
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ["ANON_KEY", "PUBLISHABLE_KEY"],
  SUPABASE_SERVICE_ROLE_KEY: ["SERVICE_ROLE_KEY", "SECRET_KEY"],
  DATABASE_URL: ["DB_URL"],
};

export function buildLocalEnv(status: EnvMap, existing: EnvMap, newSalt: () => string): EnvMap {
  const result: EnvMap = new Map(existing);

  for (const [target, sources] of Object.entries(FROM_STATUS)) {
    const source = sources.find((name) => status.get(name));
    if (!source) throw new Error(`supabase status did not report ${sources.join(" or ")} (needed for ${target})`);
    result.set(target, status.get(source)!);
  }

  result.set("NEXT_PUBLIC_SITE_URL", existing.get("NEXT_PUBLIC_SITE_URL") || "http://localhost:3000");
  result.set("NEXT_PUBLIC_TURNSTILE_SITE_KEY", TURNSTILE_TEST_SITE_KEY);
  result.set("TURNSTILE_SECRET_KEY", TURNSTILE_TEST_SECRET_KEY);
  // A new salt would orphan every device hash already in the local database: keep the old one.
  if (!existing.get("DEVICE_HASH_SALT")) result.set("DEVICE_HASH_SALT", newSalt());

  return result;
}
