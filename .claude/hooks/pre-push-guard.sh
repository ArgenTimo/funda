#!/usr/bin/env bash
#
# pre-push-guard.sh — PreToolUse hook for `git push`.
#
#   1. never push to the default branch
#   2. never force-push
#   3. never push a branch that is BEHIND its own remote — the phantom revert: the push silently
#      undoes commits somebody else already landed
#
# Worktree-aware: the checks read the branch and HEAD of the repository actually being pushed
# (`cd <wt> && git push`, `git -C <wt> push`), not the session's cwd. A false block teaches an
# agent to obfuscate the push command to evade the matcher, which is worse than no hook.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/gitfacts.sh
. "${HERE}/lib/gitfacts.sh"

input="$(cat 2>/dev/null || true)"
cmd=""
command -v jq >/dev/null 2>&1 && cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
[ -z "$cmd" ] && cmd="$(printf '%s' "$input" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -n1)"
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+(-C[[:space:]]+[^[:space:]]+[[:space:]]+)?push' || exit 0

hook_cwd=""; command -v jq >/dev/null 2>&1 && hook_cwd="$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null || true)"
target="${hook_cwd:-$PWD}"
cd_hint="$(printf '%s' "$cmd" | sed -n 's/.*\bcd[[:space:]]\+\([^[:space:];&|]*\).*/\1/p' | tail -n1)"
c_hint="$(printf '%s' "$cmd" | sed -n 's/.*git[[:space:]]\+-C[[:space:]]\+\([^[:space:]]*\).*/\1/p' | head -n1)"
for hint in "$c_hint" "$cd_hint"; do
  [ -z "$hint" ] && continue
  case "$hint" in /*) cand="$hint" ;; *) cand="${target}/${hint}" ;; esac
  [ -d "$cand" ] && target="$cand"
done

root="$(cd "$target" 2>/dev/null && git rev-parse --show-toplevel 2>/dev/null || true)"
[ -z "$root" ] && { echo "pre-push-guard: could not resolve a worktree; not blocking." >&2; exit 0; }
cd "$root" || exit 0

branch="$(git_branch)"
block() { audit_record pre-push-guard PreToolUse BLOCKED "$1"
  { echo "pre-push-guard: BLOCKED — $1"; shift; [ $# -gt 0 ] && printf '%s\n' "$@"; } >&2; exit 2; }

# Inspect only the push invocation, not the whole command line. In a compound command the push is
# often preceded by `git commit -m "...main..."`, and grepping the full string matched the branch
# name inside a commit message — a false block, which teaches a session to work around the guard.
pushargs="${cmd##*push}"
pushargs="${pushargs%%[;&|]*}"

# When the default cannot be determined, every candidate name is protected instead of one being
# guessed. An extra explicit override is cheap; a push to `master` in a repository whose default the
# guard decided was `main` is the first line of the non-negotiable list, unenforced.
for default in $(git_protected_branches); do
  matched=0
  [ "$branch" = "$default" ] && matched=1
  printf '%s' "$pushargs" | grep -Eq "[[:space:]]${default}([[:space:]]|$)" && matched=1
  printf '%s' "$pushargs" | grep -Eq "[[:space:]][^[:space:]]*:(refs/heads/)?${default}([[:space:]]|$)" && matched=1
  [ "$matched" = "0" ] && continue
  if git_default_is_certain; then note="The default branch is"; else
    note="The default branch could not be determined, so every usual name is protected. '${default}' is"; fi
  block "a push to '${default}'." \
        "${note} reached through a reviewed pull request. Always." \
        "Create a task branch, open a draft PR, and let a human merge it."
done

if printf '%s' "$cmd" | grep -Eq '(--force([^-]|$)|--force-with-lease|[[:space:]]-f([[:space:]]|$))'; then
  block "a force-push." \
        "It destroys the history a review was based on, and silently invalidates the revision" \
        "an approval was bound to."
fi

upstream="$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null || true)"
if [ -n "$upstream" ]; then
  git fetch --quiet "$(printf '%s' "$upstream" | cut -d/ -f1)" "$branch" 2>/dev/null || true
  behind="$(git rev-list --count "HEAD..${upstream}" 2>/dev/null || echo 0)"
  if [ "${behind:-0}" -gt 0 ]; then
    block "'${branch}' is ${behind} commit(s) behind ${upstream}." \
          "Pushing now would drop work that is already there." \
          "    git -C ${root} pull --rebase"
  fi
fi
# The facts this verdict rested on, not just the verdict. cline forwards one snapshot into
# every hook and we cannot; recording what each hook saw is the version of that we can have,
# so two guards in one run that disagreed about the branch or the default leave two lines.
git_facts_record pre-push-guard PreToolUse
exit 0
