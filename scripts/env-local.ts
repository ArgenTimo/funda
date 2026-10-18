// `pnpm env:local` — write .env.local from the running local Supabase stack. Prints variable names
// only, never values.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";

import { buildLocalEnv, parseEnv, serializeEnv } from "./lib/env-file";

const FILE = ".env.local";

const status = spawnSync("supabase", ["status", "-o", "env"], { encoding: "utf8" });
if (status.error || status.status !== 0) {
  console.error("`supabase status` failed. Is Docker running and the stack started (`pnpm exec supabase start`)?");
  if (status.stderr) console.error(status.stderr.trim());
  process.exit(1);
}

const existing = existsSync(FILE) ? parseEnv(readFileSync(FILE, "utf8")) : new Map<string, string>();
const env = buildLocalEnv(parseEnv(status.stdout), existing, () => randomBytes(32).toString("hex"));

writeFileSync(FILE, serializeEnv(env), { mode: 0o600 });
// The mode above applies only when the file is created.
chmodSync(FILE, 0o600);
console.log(`${FILE} written: ${[...env.keys()].join(", ")}`);
