#!/usr/bin/env bash
#
# invariants-guard.sh — PreToolUse on `git commit`. The project's own non-negotiables, on what is staged.
#
# The generic guards in this folder know nothing about what this product promises. This one runs the
# command the project declared as its structural check (`supplied.gates.invariants_cmd` in the
# profile) against the staged files, so a commit that breaks a promise — private lyrics on a public
# route, a Cyrillic comment, a payment SDK in v0.1 — is refused before it exists rather than found in
# review.
#
# `stop-verify.sh` runs the same check at the end of every turn. This is the second net, at the
# moment that matters most: a turn can end red once (the loop guard lets it), but nothing red should
# reach the history.
#
# The checker itself lives in hooks/lib/, so it is protected exactly like the hooks: a session that
# could edit the rule could switch it off.
#
# It BLOCKS on a violation. When the checker cannot run (no node, no profile entry) it says so and
# lets the commit through: a guard that cannot run is DEGRADED, never a silent pass, and never a
# wall that makes committing impossible on a machine missing an interpreter.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/gitfacts.sh
. "${HERE}/lib/gitfacts.sh" 2>/dev/null || true
# shellcheck source=lib/cmdtext.sh
. "${HERE}/lib/cmdtext.sh" 2>/dev/null || cmd_code() { printf '%s' "$1"; }

input="$(cat 2>/dev/null || true)"
cmd=""; cwd=""
if command -v jq >/dev/null 2>&1; then
  cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
  cwd="$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null || true)"
fi
[ -z "$cmd" ] && cmd="$(printf '%s' "$input" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -n1)"
code="$(cmd_code "$cmd" 2>/dev/null || printf '%s' "$cmd")"
printf '%s' "$code" | grep -Eq '(^|[;&|[:space:]])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit([[:space:]]|$)' \
  || { audit_record invariants-guard PreToolUse SKIPPED "not a git commit"; exit 0; }

root=""
command -v git_root >/dev/null 2>&1 && root="$(git_root "${cwd:-$PWD}")"
[ -n "$root" ] || root="${CLAUDE_PROJECT_DIR:-$PWD}"
cd "$root" || exit 0

profile="${root}/.ai-worker/project-profile.yml"
inv=""
if [ -f "$profile" ]; then
  if command -v yq >/dev/null 2>&1; then
    inv="$(yq -r '.supplied.gates.invariants_cmd // ""' "$profile" 2>/dev/null || true)"
    [ "$inv" = "null" ] && inv=""
  fi
  [ -z "$inv" ] && inv="$(sed -nE 's/^[[:space:]]+invariants_cmd:[[:space:]]*"?([^"#]*[^"#[:space:]])"?.*$/\1/p' "$profile" | head -n1)"
fi
if [ -z "$inv" ]; then
  audit_record invariants-guard PreToolUse SKIPPED "no supplied.gates.invariants_cmd in the profile"
  exit 0
fi

first="$(printf '%s' "$inv" | awk '{print $1}')"
if ! command -v "$first" >/dev/null 2>&1; then
  msg="invariants-guard: DEGRADED — \`${first}\` is not installed, so the project invariants were not checked on this commit."
  if command -v jq >/dev/null 2>&1; then jq -cn --arg m "$msg" '{systemMessage: $m}'; else echo "$msg" >&2; fi
  audit_record invariants-guard PreToolUse DEGRADED "${first} not installed"
  exit 0
fi

staged="$(git diff --cached --name-only --diff-filter=ACMR 2>/dev/null || true)"
[ -z "$staged" ] && { audit_record invariants-guard PreToolUse SKIPPED "nothing staged"; exit 0; }

# The declared command checks the changed files by default; for a commit, exactly the staged ones.
# The staged content is what will be committed, so the checker reads the index, not the worktree.
check_cmd="$(printf '%s' "$inv" | sed -E 's/[[:space:]]--changed([[:space:]]|$)/ /') --staged"
# shellcheck disable=SC2294
out="$(eval "$check_cmd" 2>&1)"; status=$?
if [ "$status" -eq 0 ]; then
  audit_record invariants-guard PreToolUse ALLOWED "invariants hold on the staged files"
  exit 0
fi

if [ "$status" -ge 3 ]; then
  {
    echo "invariants-guard: DEGRADED — the checker could not run (exit ${status}):"
    printf '%s\n' "$out" | tail -n 8
  } >&2
  audit_record invariants-guard PreToolUse DEGRADED "checker error exit ${status}"
  exit 0
fi

{
  echo "invariants-guard: BLOCKED — the staged change breaks a project invariant."
  printf '%s\n' "$out" | tail -n 30
  echo
  echo "These are the promises in CLAUDE.md's non-negotiables. Fix the change, not the check:"
  echo "the checker lives in .claude/hooks/lib/ and its configuration in .ai-worker/, and neither is"
  echo "editable from a session. If a rule is wrong for a real reason, say so in the report."
} >&2
audit_record invariants-guard PreToolUse BLOCKED "invariant violation in staged files"
exit 2
