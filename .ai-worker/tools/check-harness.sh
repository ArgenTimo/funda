#!/usr/bin/env bash
#
# check-harness.sh — is this machine able to run the harness, and is the harness intact?
#
#     bash .ai-worker/tools/check-harness.sh
#
# The first thing to run on a new machine, and the first thing to run when a guard seems not to
# fire. It prints one line per check and a verdict. It changes nothing.
#
# Three layers, in the order a failure in each one hides the next:
#   1. tools      — the hooks need jq, git, perl, python3; the project needs node, pnpm, docker,
#                   supabase, gh. A missing jq is the worst case: most guards then cannot read
#                   their input and allow everything.
#   2. wiring     — every hook registered in settings.json exists and is executable.
#   3. content    — settings.json parses, the profile is coherent, the manifest matches.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT" || exit 3

bad=0; warn=0
ok()   { printf '  ok    %s\n' "$1"; }
miss() { printf '  FAIL  %s\n' "$1"; bad=$((bad + 1)); }
soft() { printf '  warn  %s\n' "$1"; warn=$((warn + 1)); }

echo "tools the hooks need:"
for bin in jq git perl python3; do
  if command -v "$bin" >/dev/null 2>&1; then ok "$bin"; else miss "$bin is not installed"; fi
done
if python3 -c 'import yaml' >/dev/null 2>&1; then ok "python3 PyYAML"; else soft "PyYAML missing: profile and manifest checks degrade (python3 -m pip install --user pyyaml)"; fi
command -v gitleaks >/dev/null 2>&1 && ok "gitleaks" || soft "gitleaks not installed: secret-scan falls back to the pattern file"

echo "tools the project needs:"
for bin in node pnpm docker supabase gh; do
  if command -v "$bin" >/dev/null 2>&1; then ok "$bin $("$bin" --version 2>/dev/null | head -n1 | tr -d '\n')"; else soft "$bin is not installed"; fi
done
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  [ "${major:-0}" -ge 20 ] && ok "node >= 20" || miss "node ${major} is too old; the project needs 20 or newer"
fi
if command -v docker >/dev/null 2>&1; then
  docker info >/dev/null 2>&1 && ok "docker daemon is running" || soft "docker is installed but not running (supabase start needs it)"
fi

echo "hook wiring:"
if python3 -m json.tool .claude/settings.json >/dev/null 2>&1; then
  ok "settings.json parses"
  while IFS= read -r cmd; do
    path="${cmd/\$\{CLAUDE_PROJECT_DIR\}/$ROOT}"
    if [ ! -f "$path" ]; then miss "registered hook missing: ${path#"$ROOT"/}"
    elif [ ! -x "$path" ]; then miss "registered hook not executable: ${path#"$ROOT"/} (chmod +x)"
    fi
  done < <(python3 -c 'import json,sys
d=json.load(open(".claude/settings.json"))
for es in d.get("hooks",{}).values():
    for e in es:
        for h in e.get("hooks",[]):
            print(h.get("command",""))' | sort -u)
  [ "$bad" -eq 0 ] && ok "every registered hook exists and is executable"
else
  miss "settings.json does not parse"
fi
for f in .claude/hooks/*.sh .claude/hooks/lib/*.sh; do
  bash -n "$f" 2>/dev/null || miss "syntax error: $f"
done

echo "configuration:"
python3 -I .ai-worker/tools/check-profile.py | sed 's/^/  /'
python3 -I .ai-worker/tools/manifest.py verify | sed 's/^/  /'
if command -v node >/dev/null 2>&1 && git rev-parse --git-dir >/dev/null 2>&1; then
  node .claude/hooks/lib/funda-invariants.mjs --all >/dev/null 2>&1; rc=$?
  case "$rc" in
    0) ok "project invariants hold on the whole tree" ;;
    1) miss "project invariants are violated: node .claude/hooks/lib/funda-invariants.mjs --all" ;;
    *) soft "the invariants checker could not run (exit $rc)" ;;
  esac
fi

echo
if [ "$bad" -gt 0 ]; then
  echo "check-harness: ${bad} failure(s), ${warn} warning(s). Fix the failures before trusting a green gate."
  exit 1
fi
echo "check-harness: ready (${warn} warning(s))."
exit 0
