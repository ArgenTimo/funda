#!/usr/bin/env node
// funda-invariants.mjs — the project's non-negotiables, checked mechanically.
//
// CLAUDE.md states seven promises. Five of them have a shape a script can see, and a promise a
// script can see should not depend on a reviewer noticing it:
//
//   private-field      song lyrics and chords never on a path an anonymous request reaches,
//                      never in a client component outside the stage UI, never in a public view
//   language           English only, except in translation catalogues and i18n fixtures
//   banned-dependency  no payment SDK while the platform moves no money (v0.1)
//   secret-exposure    no NEXT_PUBLIC_ name for a secret, no server-only env name in client code
//   i18n-parity        every catalogue carries exactly the keys of the master catalogue
//   migration-frozen   a committed migration is never modified or deleted (staged mode only)
//
// Configuration: .ai-worker/funda-invariants.json. This file and its configuration are both
// protected by scope-guard, so the session being checked cannot edit the check.
//
// Usage:  node funda-invariants.mjs [--all | --changed | --staged] [--root DIR] [--json] [paths...]
//   --all      every tracked and untracked-but-not-ignored file
//   --changed  files changed on this branch, in the worktree, staged or untracked (default)
//   --staged   the staged files, read from the index — what a commit would contain
// Exit: 0 holds · 1 violation · 3 could not run (no config, not a repository). Warnings never fail.
//
// No dependencies beyond Node itself: it runs before `pnpm install` has ever happened.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, basename } from "node:path";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

let root = opt("--root");
const mode = flag("--all") ? "all" : flag("--staged") ? "staged" : "changed";
const asJson = flag("--json");
const explicit = args.filter(
  (a, i) => !a.startsWith("--") && args[i - 1] !== "--root",
);

function git(argv, opts = {}) {
  return execFileSync("git", argv, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
}

function fail(code, message) {
  process.stderr.write(`funda-invariants: ${message}\n`);
  process.exit(code);
}

try {
  root = root ?? execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {
  fail(3, "not inside a git repository");
}

const configPath = join(root, ".ai-worker", "funda-invariants.json");
if (!existsSync(configPath)) fail(3, `no configuration at ${configPath}`);
let config;
try {
  config = JSON.parse(readFileSync(configPath, "utf8"));
} catch (e) {
  fail(3, `configuration does not parse: ${e.message}`);
}

// --- globbing ------------------------------------------------------------------------------------
function globToRegex(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}
const matcher = (globs = []) => {
  const res = globs.map(globToRegex);
  return (path) => res.some((r) => r.test(path));
};

// --- the file set --------------------------------------------------------------------------------
const lines = (s) => s.split("\n").map((l) => l.trim()).filter(Boolean);

function hasHead() {
  try {
    git(["rev-parse", "--verify", "HEAD"]);
    return true;
  } catch {
    return false;
  }
}

function mergeBase() {
  for (const ref of ["origin/HEAD", "origin/main", "origin/master"]) {
    try {
      return git(["merge-base", "HEAD", ref]).trim();
    } catch {
      /* try the next one */
    }
  }
  return null;
}

function fileSet() {
  if (explicit.length) return explicit;
  if (mode === "staged") return lines(git(["diff", "--cached", "--name-only", "--diff-filter=ACMR"]));
  const all = () => lines(git(["ls-files", "-co", "--exclude-standard"]));
  if (mode === "all" || !hasHead()) return all();
  const set = new Set();
  const base = mergeBase();
  if (base) lines(git(["diff", "--name-only", "--diff-filter=ACMR", `${base}...HEAD`])).forEach((f) => set.add(f));
  lines(git(["diff", "--name-only", "--diff-filter=ACMR"])).forEach((f) => set.add(f));
  lines(git(["diff", "--cached", "--name-only", "--diff-filter=ACMR"])).forEach((f) => set.add(f));
  lines(git(["ls-files", "-o", "--exclude-standard"])).forEach((f) => set.add(f));
  return [...set];
}

const BINARY_EXT = /\.(png|jpe?g|gif|webp|avif|ico|pdf|woff2?|ttf|otf|eot|mp3|mp4|webm|mov|zip|gz|tgz|br|wasm|lockb|db|sqlite)$/i;

function read(path) {
  if (BINARY_EXT.test(path)) return null;
  try {
    let text;
    if (mode === "staged" && !explicit.length) {
      text = git(["show", `:${path}`]);
    } else {
      const full = join(root, path);
      if (!existsSync(full) || !statSync(full).isFile() || statSync(full).size > 2 * 1024 * 1024) return null;
      text = readFileSync(full, "utf8");
    }
    if (text.includes("\u0000")) return null;
    return text;
  } catch {
    return null;
  }
}

// --- results -------------------------------------------------------------------------------------
const violations = [];
const warnings = [];
const report = (list, rule, path, line, message) => list.push({ rule, path, line, message });

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

function isClientComponent(text) {
  for (const raw of text.split("\n")) {
    const l = raw.trim();
    if (!l || l.startsWith("//") || l.startsWith("/*") || l.startsWith("*")) continue;
    return /^["']use client["'];?$/.test(l);
  }
  return false;
}

// --- rules ---------------------------------------------------------------------------------------
const pf = config.private_fields ?? {};
const privateNames = pf.names ?? [];
const privateRe = privateNames.length ? new RegExp(`\\b(${privateNames.join("|")})\\b`) : null;
const inForbidden = matcher(pf.forbidden_paths);
const clientAllowed = matcher(pf.client_component_allow);
// Tests must be able to name the field: the e2e test that proves it never leaks has to say which
// field it is looking for.
const isTest = matcher(pf.test_allow);
const isSql = matcher(pf.sql_globs);
const CODE = /\.(m?[jt]sx?|cjs|sql|json)$/;

function checkPrivateFields(path, text) {
  if (!privateRe || !CODE.test(path) || isTest(path)) return;
  const m = privateRe.exec(text);
  if (m && inForbidden(path)) {
    report(violations, "private-field", path, lineOf(text, m.index),
      `"${m[1]}" on a path an anonymous request can reach. Lyrics and chords are the artist's private notes; read them only in authenticated server code and the stage UI.`);
    return;
  }
  if (m && pf.forbidden_in_client_components && /\.[jt]sx?$/.test(path) && isClientComponent(text) && !clientAllowed(path)) {
    report(violations, "private-field", path, lineOf(text, m.index),
      `"${m[1]}" in a 'use client' module outside the stage UI. Everything a client component holds is shipped to the browser.`);
  }
  if (isSql(path)) {
    const prefix = (pf.public_view_prefix ?? "public_").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const viewRe = new RegExp(`create\\s+(?:or\\s+replace\\s+)?view\\s+(?:"?\\w+"?\\.)?"?(${prefix}\\w*)"?[\\s\\S]*?;`, "gi");
    for (const v of text.matchAll(viewRe)) {
      const body = v[0];
      const leak = privateRe.exec(body);
      if (leak) {
        report(violations, "private-field", path, lineOf(text, v.index + leak.index),
          `public view ${v[1]} selects ${leak[1]}. Public views list their columns explicitly and never the private ones.`);
      } else if (/select\s+(?:distinct\s+)?(?:\w+\.)?\*/i.test(body)) {
        report(violations, "private-field", path, lineOf(text, v.index),
          `public view ${v[1]} uses SELECT *. A column added to the base table later would become public without anyone deciding it; list the columns.`);
      }
    }
  }
}

const lang = config.language ?? {};
const isForeign = matcher(lang.foreign_data);
const isEnglishOnly = matcher(lang.english_only);
const isSkipped = matcher(lang.skip);
// Greek through Ethiopic and the rest of the non-Latin block up to U+1FFF, CJK, Hangul, Hebrew and
// Arabic presentation forms. Latin with diacritics (U+00C0-U+024F) is deliberately allowed.
const FOREIGN_SCRIPT = /[\u0370-\u1FFF\u2E80-\u9FFF\uAC00-\uD7AF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

function checkLanguage(path, text) {
  if (isSkipped(path)) return;
  if (isForeign(path) && !isEnglishOnly(path)) return;
  let found = 0;
  const rows = text.split("\n");
  for (let i = 0; i < rows.length && found < 3; i++) {
    const m = FOREIGN_SCRIPT.exec(rows[i]);
    if (m) {
      found++;
      const snippet = rows[i].trim().slice(0, 60);
      report(violations, "language", path, i + 1,
        `text outside the declared language (English): "${snippet}". Non-English text belongs in messages/<locale>.json.`);
    }
  }
}

const banned = new Set(config.banned_dependencies?.names ?? []);
function checkDependencies(path, text) {
  if (basename(path) !== "package.json" || path.includes("node_modules/")) return;
  let pkg;
  try {
    pkg = JSON.parse(text);
  } catch {
    return;
  }
  for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    for (const name of Object.keys(pkg[field] ?? {})) {
      if (banned.has(name)) {
        report(violations, "banned-dependency", path, null,
          `${name} in ${field}. v0.1 moves no money through the platform, so no payment SDK is installed (docs/05-payments.md).`);
      }
    }
  }
}

const sec = config.secrets ?? {};
const serverOnly = sec.server_only_env ?? [];
const publicWords = sec.public_prefix_forbidden_words ?? [];
const publicSecretRe = publicWords.length ? new RegExp(`\\bNEXT_PUBLIC_\\w*(${publicWords.join("|")})\\w*`) : null;
const serverOnlyRe = serverOnly.length ? new RegExp(`\\b(${serverOnly.join("|")})\\b`) : null;

function checkSecrets(path, text) {
  if (!/\.(m?[jt]sx?|cjs|json|ya?ml|toml)$|(^|\/)\.env\.example$|Dockerfile$/.test(path)) return;
  if (path === ".ai-worker/funda-invariants.json") return;
  const m = publicSecretRe?.exec(text);
  if (m) {
    report(violations, "secret-exposure", path, lineOf(text, m.index),
      `${m[0]}: the NEXT_PUBLIC_ prefix compiles this value into the browser bundle. A secret never carries it.`);
  }
  if (/\.[jt]sx?$/.test(path) && isClientComponent(text)) {
    const s = serverOnlyRe?.exec(text);
    if (s) {
      report(violations, "secret-exposure", path, lineOf(text, s.index),
        `${s[1]} referenced in a 'use client' module. Server-only configuration is read in server code and passed down as data, never the other way.`);
    }
  }
}

function flattenKeys(obj, prefix = "", out = new Set()) {
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) flattenKeys(v, prefix ? `${prefix}.${k}` : k, out);
  } else out.add(prefix);
  return out;
}

function checkI18nParity() {
  const i18n = config.i18n ?? {};
  const dir = i18n.dir ?? "messages";
  const master = i18n.master ?? "en.json";
  const ignore = new Set(i18n.ignore ?? []);
  const strict = new Set(i18n.strict ?? []);
  const masterPath = `${dir}/${master}`;
  let masterKeys;
  let catalogues;
  try {
    const listing = lines(git(["ls-files", "-co", "--exclude-standard", "--", `${dir}/*.json`]));
    if (!listing.includes(masterPath)) return;
    const parse = (p) => JSON.parse(mode === "staged" ? git(["show", `:${p}`]) : readFileSync(join(root, p), "utf8"));
    masterKeys = flattenKeys(parse(masterPath));
    catalogues = listing.filter((p) => p !== masterPath && !ignore.has(basename(p)));
    for (const p of catalogues) {
      let keys;
      try {
        keys = flattenKeys(parse(p));
      } catch (e) {
        report(violations, "i18n-parity", p, null, `does not parse as JSON: ${e.message}`);
        continue;
      }
      const missing = [...masterKeys].filter((k) => !keys.has(k));
      const extra = [...keys].filter((k) => !masterKeys.has(k));
      if (!missing.length && !extra.length) continue;
      const locale = basename(p, ".json");
      const list = strict.has(locale) ? violations : warnings;
      const parts = [];
      if (missing.length) parts.push(`${missing.length} missing (${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ", ..." : ""})`);
      if (extra.length) parts.push(`${extra.length} not in ${master} (${extra.slice(0, 3).join(", ")}${extra.length > 3 ? ", ..." : ""})`);
      report(list, "i18n-parity", p, null, `${parts.join("; ")}. Add keys to ${master} first, then run pnpm i18n:translate.`);
    }
  } catch (e) {
    report(warnings, "i18n-parity", masterPath, null, `could not compare catalogues: ${e.message}`);
  }
}

function checkFrozenMigrations() {
  if (mode !== "staged" || !hasHead()) return;
  const isMigration = matcher(config.migrations?.globs);
  const rows = lines(git(["diff", "--cached", "--name-status"]));
  for (const row of rows) {
    const [status, ...rest] = row.split(/\s+/);
    const path = rest[0];
    if (!path || !isMigration(path) || status.startsWith("A")) continue;
    try {
      git(["cat-file", "-e", `HEAD:${path}`]);
    } catch {
      continue;
    }
    report(violations, "migration-frozen", path, null,
      `a committed migration is being ${status.startsWith("D") ? "deleted" : status.startsWith("R") ? "renamed" : "modified"}. It may already have run somewhere; move the schema forward with a new migration.`);
  }
}

// --- run -----------------------------------------------------------------------------------------
let files;
try {
  files = fileSet();
} catch (e) {
  fail(3, `could not list files: ${e.message}`);
}

for (const path of files) {
  const text = read(path);
  if (text === null) continue;
  checkPrivateFields(path, text);
  checkLanguage(path, text);
  checkDependencies(path, text);
  checkSecrets(path, text);
}
checkI18nParity();
checkFrozenMigrations();

if (asJson) {
  process.stdout.write(`${JSON.stringify({ mode, files: files.length, violations, warnings }, null, 2)}\n`);
} else {
  const fmt = (v) => `  ${v.rule.padEnd(17)} ${v.path}${v.line ? `:${v.line}` : ""}  ${v.message}`;
  if (warnings.length) process.stdout.write(`funda-invariants: ${warnings.length} warning(s)\n${warnings.map(fmt).join("\n")}\n`);
  if (violations.length) {
    process.stdout.write(`funda-invariants: ${violations.length} violation(s) in ${mode} files\n${violations.map(fmt).join("\n")}\n`);
  } else {
    process.stdout.write(`funda-invariants: holds (${files.length} ${mode} file(s) checked)\n`);
  }
}
process.exit(violations.length ? 1 : 0);
