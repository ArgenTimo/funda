import util from "node:util";
import { describe, expect, it } from "vitest";

import { buildLocalEnv, parseEnv, serializeEnv, TURNSTILE_TEST_SECRET_KEY, TURNSTILE_TEST_SITE_KEY } from "./env-file";

const STATUS = `API_URL="http://127.0.0.1:54321"
DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
ANON_KEY="anon-from-status"
SERVICE_ROLE_KEY="service-from-status"
STUDIO_URL="http://127.0.0.1:54323"
`;

describe("parseEnv", () => {
  it("reads quoted and bare values and skips comments and blanks", () => {
    const env = parseEnv('# comment\n\nA="x y"\nB=plain\nC=\'single\'\nnot a line\n');
    expect(Object.fromEntries(env)).toEqual({ A: "x y", B: "plain", C: "single" });
  });

  it("reads hand-edited lines the way Node does", () => {
    const env = parseEnv("A=value # comment\nexport B=exported\n");
    expect(env.get("A")).toBe("value");
    expect(env.get("B")).toBe("exported");
  });

  it("keeps an equals sign inside the value", () => {
    expect(parseEnv("URL=postgres://a/b?x=1").get("URL")).toBe("postgres://a/b?x=1");
  });
});

describe("buildLocalEnv", () => {
  const salt = () => "new-salt";

  it("maps supabase status to the app's variables", () => {
    const env = buildLocalEnv(parseEnv(STATUS), new Map(), salt);
    expect(env.get("NEXT_PUBLIC_SUPABASE_URL")).toBe("http://127.0.0.1:54321");
    expect(env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")).toBe("anon-from-status");
    expect(env.get("SUPABASE_SERVICE_ROLE_KEY")).toBe("service-from-status");
    expect(env.get("DATABASE_URL")).toBe("postgresql://postgres:postgres@127.0.0.1:54322/postgres");
    expect(env.get("NEXT_PUBLIC_TURNSTILE_SITE_KEY")).toBe(TURNSTILE_TEST_SITE_KEY);
    expect(env.get("TURNSTILE_SECRET_KEY")).toBe(TURNSTILE_TEST_SECRET_KEY);
    expect(env.get("NEXT_PUBLIC_SITE_URL")).toBe("http://localhost:3000");
    expect(env.get("DEVICE_HASH_SALT")).toBe("new-salt");
  });

  it("does not copy unrelated status values", () => {
    expect(buildLocalEnv(parseEnv(STATUS), new Map(), salt).has("STUDIO_URL")).toBe(false);
  });

  it("keeps the developer's own values and the existing salt", () => {
    const existing = new Map([
      ["SEED_ADMIN_EMAIL", "owner@example.com"],
      ["LLM_API_KEY", "kept"],
      ["DEVICE_HASH_SALT", "old-salt"],
      ["DATABASE_URL", "stale"],
    ]);
    const env = buildLocalEnv(parseEnv(STATUS), existing, salt);
    expect(env.get("SEED_ADMIN_EMAIL")).toBe("owner@example.com");
    expect(env.get("LLM_API_KEY")).toBe("kept");
    expect(env.get("DEVICE_HASH_SALT")).toBe("old-salt");
    expect(env.get("DATABASE_URL")).toBe("postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  });

  it("accepts the newer publishable/secret key names", () => {
    const status = parseEnv('API_URL=http://x\nDB_URL=postgres://y\nPUBLISHABLE_KEY=pub\nSECRET_KEY=sec\n');
    const env = buildLocalEnv(status, new Map(), salt);
    expect(env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")).toBe("pub");
    expect(env.get("SUPABASE_SERVICE_ROLE_KEY")).toBe("sec");
  });

  it("fails loudly when the stack did not report a value", () => {
    const withoutDb = parseEnv("API_URL=http://x\nANON_KEY=a\nSERVICE_ROLE_KEY=s\n");
    expect(() => buildLocalEnv(withoutDb, new Map(), salt)).toThrow(/DB_URL/);
  });
});

describe("serializeEnv", () => {
  it("round-trips through parseEnv, quoting values that need it", () => {
    const env = new Map([
      ["A", "plain"],
      ["B", "with space"],
      ["C", 'quote"inside'],
      ["D", `both"and'`],
    ]);
    expect(parseEnv(serializeEnv(env))).toEqual(env);
  });

  it("writes what Node's own env loader reads back unchanged", () => {
    const env = new Map([
      ["FUNDA_TEST_SPACE", "with space"],
      ["FUNDA_TEST_QUOTE", 'quote"inside'],
    ]);
    expect(Object.fromEntries(parseEnvWithNode(serializeEnv(env)))).toEqual(Object.fromEntries(env));
  });

  it("refuses a multi-line value", () => {
    expect(() => serializeEnv(new Map([["K", "a\nb"]]))).toThrow(/multi-line/);
  });
});

function parseEnvWithNode(text: string): Map<string, string> {
  return new Map(Object.entries(util.parseEnv(text)).map(([key, value]) => [key, String(value)]));
}
