#!/usr/bin/env bash
#
# stop-verify.sh — Stop hook: refuse to end a turn on a broken tree.
#
# Stack-agnostic. Every command is resolved from .ai-worker/project-profile.yml, so this
# file is identical in every project ai-worker serves:
#
#   detected.ci.test_cmd          the exact command the pipeline gate runs (preferred)
#   toolchain.<lang>.test         the per-language full-suite runner (fallback)
#   toolchain.<lang>.lint         formatter / linter
#   toolchain.<lang>.typecheck    type check, where the stack has one
#   supplied.gates.invariants_cmd a project-specific structural check (always blocking)
#   supplied.policy.typecheck_gate  advisory (default) | blocking
#
# A null entry is NEVER guessed. It degrades to an advisory line naming what is missing, so an
# unknown toolchain produces a warning rather than a false block or a silent pass.
#
# Scope:  lint (blocking) · test (blocking) · invariants (blocking) · typecheck (advisory, or
#         blocking when the profile says so)
#
# A package-manager command whose script is not defined yet (`pnpm lint` before `package.json` has a
# `lint` script) is reported as needs_toolchain rather than run. Running it would fail for a reason
# that is not a defect, block a greenfield project's first turns, and teach the session that a red
# gate is noise. It is NOT reported as passed: the advisory names the missing script every turn.
# Loop guard: never blocks twice in a row.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/gitfacts.sh
. "${HERE}/lib/gitfacts.sh" 2>/dev/null || true

input="$(cat 2>/dev/null || true)"

json_str() {
  local v=""
  if command -v jq >/dev/null 2>&1; then
    v="$(printf '%s' "$input" | jq -r --arg k "$1" '.[$k] // empty' 2>/dev/null || true)"
  fi
  if [ -z "$v" ]; then
    v="$(printf '%s' "$input" | sed -n "s/.*\"$1\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" | head -n1)"
  fi
  printf '%s' "$v"
}

# Bind the gates to the session's OWN worktree, not an inherited CLAUDE_PROJECT_DIR: with one
# worktree per ticket, a hook must never lint another ticket's branch.
hook_cwd="$(json_str cwd)"
root=""
[ -n "$hook_cwd" ] && [ -d "$hook_cwd" ] && root="$(cd "$hook_cwd" && git rev-parse --show-toplevel 2>/dev/null || true)"
[ -z "$root" ] && root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
# Physical, so one directory has one spelling in the log regardless of how it was reached.
root="$(cd "$root" 2>/dev/null && pwd -P || printf %s "$root")"
cd "$root" || exit 0

session="$(json_str session_id)"; [ -z "$session" ] && session="default"
marker="${TMPDIR:-/tmp}/aiw-stop-verify.$(printf '%s' "$session" | tr -c 'a-zA-Z0-9' '_')"
if printf '%s' "$input" | grep -q '"stop_hook_active"[[:space:]]*:[[:space:]]*true' || [ -f "$marker" ]; then
  rm -f "$marker" 2>/dev/null; exit 0
fi

# --- Profile ------------------------------------------------------------------
# Look for the profile in this worktree, then in the workspace root above it.
profile=""
for p in "$root/.ai-worker/project-profile.yml" \
         "$root/../.ai-worker/project-profile.yml" \
         "${CLAUDE_PROJECT_DIR:-}/.ai-worker/project-profile.yml"; do
  [ -f "$p" ] && profile="$p" && break
done
if [ -z "$profile" ]; then
  echo "stop-verify: no project profile found — run project-bootstrap. Gates skipped." >&2
  audit_record stop-verify Stop DEGRADED "no project profile; gates skipped"
  exit 0
fi

# Minimal YAML reader: `yq` when present, else an indentation-aware awk fallback.
# Usage: pval <dotted.path>
pval() {
  if command -v yq >/dev/null 2>&1; then
    v="$(yq -r ".$1 // \"\"" "$profile" 2>/dev/null || true)"
    [ "$v" = "null" ] && v=""
    printf '%s' "$v"; return
  fi
  local pathfile
  pathfile="$(mktemp "${TMPDIR:-/tmp}/aiw_path.XXXXXX" 2>/dev/null)" || return 0
  printf '%s' "$1" | tr '.' '\n' > "$pathfile"
  awk -v pathfile="$pathfile" '
    BEGIN { n=0; while ((getline k < pathfile) > 0) { key[++n]=k } depth=1 }
    {
      line=$0
      sub(/[[:space:]]+#.*$/, "", line)
      if (line ~ /^[[:space:]]*$/) next
      match(line, /^[[:space:]]*/); ind=RLENGTH
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", line)
      split(line, kv, ":")
      k=kv[1]
      if (k == key[depth] && ind == (depth-1)*2) {
        if (depth == n) {
          v=substr(line, index(line, ":")+1)
          gsub(/^[[:space:]]+|[[:space:]]+$/, "", v)
          gsub(/^"|"$|^'"'"'|'"'"'$/, "", v)
          if (v == "null" || v == "~") v=""
          print v; exit
        }
        depth++
      }
    }
  ' "$profile"
  rm -f "$pathfile"
}

langs="$(pval detected.languages)"
[ -z "$langs" ] && langs="$(pval detected.primary_language)"
# Normalised across the three shapes a list arrives in: inline `[a, b]` (awk fallback), a JSON array
# (python yq), and `- a` lines (go yq). The last one used to yield a language called "-".
langs="$(printf '%s' "$langs" | tr -d '[]",' | tr -s ' \t\n' '\n' | sed 's/^- *//' \
         | grep -E '^[A-Za-z0-9_+.]+$' | tr '\n' ' ')"
[ -z "$langs" ] && { echo "stop-verify: no languages in the profile — gates skipped." >&2; exit 0; }

# --- What changed -------------------------------------------------------------
# One definition of "what changed", shared with the other hooks (lib/gitfacts.sh). This used to be
# derived here with a profile path that did not exist (`code_host.default_branch` instead of
# `supplied.code_host.default_branch`), so the fallback silently compared against HEAD.
# Untracked files count too: on a greenfield branch the new file IS the change.
if command -v git_changed_files >/dev/null 2>&1; then
  changed="$( { git_changed_files; git ls-files --others --exclude-standard 2>/dev/null; } | sort -u || true)"
else
  changed="$( { git diff --name-only --diff-filter=ACMR 2>/dev/null;
                git diff --name-only --cached --diff-filter=ACMR 2>/dev/null;
                git ls-files --others --exclude-standard 2>/dev/null; } | sort -u || true)"
fi
[ -z "$changed" ] && { audit_record stop-verify Stop SKIPPED "no changed files"; exit 0; }

# Docs-only turns are a no-op: no source file, no gate.
if ! printf '%s\n' "$changed" | grep -qvE '\.(md|txt|rst|adoc)$|^docs/'; then
  audit_record stop-verify Stop SKIPPED "documentation-only turn"
  exit 0
fi

fail=""; note=""

# script_missing <command> — true when the command is `<pm> [run] <script>` and package.json does
# not define <script>. Only the four JavaScript package managers; anything else is run as written.
script_missing() {
  local c="$1" pm sub script
  pm="$(printf '%s' "$c" | awk '{print $1}')"
  case "$pm" in pnpm|npm|yarn|bun) ;; *) return 1 ;; esac
  sub="$(printf '%s' "$c" | awk '{print $2}')"
  case "$sub" in -s|--silent) sub="$(printf '%s' "$c" | awk '{print $3}')"; c="$(printf '%s' "$c" | sed -E 's/[[:space:]]+(-s|--silent)//')" ;; esac
  case "$sub" in
    run|run-script) script="$(printf '%s' "$c" | awk '{print $3}')" ;;
    exec|dlx|x|install|i|add) return 1 ;;
    *) script="$sub" ;;
  esac
  [ -z "$script" ] && return 1
  [ -f package.json ] || return 0
  if command -v jq >/dev/null 2>&1; then
    jq -e --arg s "$script" '.scripts[$s] // empty' package.json >/dev/null 2>&1 && return 1
    return 0
  fi
  grep -q "\"${script}\"[[:space:]]*:" package.json && return 1
  return 0
}

run() { local label="$1"; shift
  local out first
  first="$(printf '%s' "$*" | awk '{print $1}')"
  case "$first" in *=*|\(*|\{*) first="" ;; esac
  if [ -n "$first" ] && ! command -v "$first" >/dev/null 2>&1; then
    note="${note}stop-verify: ${label} NOT RUN — \`${first}\` is not installed on this machine (needs_toolchain).
"
    audit_record stop-verify Stop DEGRADED "${label}: ${first} not installed"
    return 0
  fi
  if script_missing "$*"; then
    note="${note}stop-verify: ${label} skipped — \`$*\` names a script package.json does not define yet (needs_toolchain).
"
    return 0
  fi
  # The command is a profile string, so it is evaluated as one string on purpose.
  # shellcheck disable=SC2294
  if ! out="$(eval "$@" 2>&1)"; then
    fail="${fail}
--- ${label} ---
$(printf '%s' "$out" | tail -n 40)"
  fi
}

# --- Per language -------------------------------------------------------------
for lang in $langs; do
  [ -z "$lang" ] && continue
  lint="$(pval "toolchain.${lang}.lint")"
  tc="$(pval "toolchain.${lang}.typecheck")"

  if [ -n "$lint" ]; then run "lint (${lang})" "$lint"; else
    note="${note}stop-verify: toolchain.${lang}.lint is null — lint gate skipped (needs_toolchain).
"; fi

  if [ -n "$tc" ]; then
    if [ "$(pval supplied.policy.typecheck_gate)" = "blocking" ]; then
      run "typecheck (${lang})" "$tc"
    elif ! script_missing "$tc"; then
      tc_out="$(eval "$tc" 2>&1 || true)"
      printf '%s' "$tc_out" | grep -qiE '\berror\b' && note="${note}stop-verify: typecheck (${lang}) advisory:
$(printf '%s' "$tc_out" | tail -n 12)
"
    fi
  fi
done

# --- Project invariants -------------------------------------------------------
# A structural check the project declares (supplied.gates.invariants_cmd). Supplied, not detected:
# a human decided these properties must hold, so a red result always blocks.
inv="$(pval supplied.gates.invariants_cmd)"
[ -n "$inv" ] && run "project invariants" "$inv"

# --- Tests: the CI gate command first ----------------------------------------
test_cmd="$(pval detected.ci.test_cmd)"
if [ -z "$test_cmd" ]; then
  for lang in $langs; do
    c="$(pval "toolchain.${lang}.test")"
    [ -n "$c" ] && run "tests (${lang})" "$c"
    [ -z "$c" ] && note="${note}stop-verify: toolchain.${lang}.test is null — test gate skipped (needs_toolchain).
"
  done
else
  run "tests (ci gate command)" "$test_cmd"
fi

# Notes (needs_toolchain, a tool not installed, typecheck advisories) on a turn that passes: a Stop
# hook's stderr on exit 0 reaches nobody, so they go out as a systemMessage the person sees.
emit_notes() {
  [ -n "$note" ] || return 0
  if command -v jq >/dev/null 2>&1; then
    jq -cn --arg m "$note" '{systemMessage: $m}'
  else
    printf '%s' "$note" >&2
  fi
}

if [ -n "$fail" ]; then
  branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
  {
    echo "stop-verify: BLOCKED — the tree is red in ${root} (${branch})."
    echo "$fail"
    echo
    echo "A red gate is not a reason to summarise progress; it is the work that is left."
  } >&2
  [ -n "$note" ] && printf '%s' "$note" >&2
  : > "$marker"
  audit_record stop-verify Stop BLOCKED "gate red"
  exit 2
fi
# Which tree was gated, because the log is shared across a checkout's worktrees and "a gate passed"
# without a tree is a claim about an unnamed subject.
emit_notes
audit_record stop-verify Stop ALLOWED "gate green tree=${root}"
exit 0
