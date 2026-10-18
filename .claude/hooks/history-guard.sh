#!/usr/bin/env bash
#
# history-guard.sh — PreToolUse on the git operations that destroy work rather than change it.
#
# `pre-push-guard.sh` protects what has left the machine. This protects what has not, and that is
# the more common loss: an executor meets a confusing tree, reaches for `git reset --hard` to get
# back to a known state, and deletes an hour of uncommitted work that existed nowhere else.
#
# The distinguishing property of everything below is that **git keeps no record of it**. A bad
# commit is recoverable from the reflog; a bad merge is revertible. Uncommitted changes discarded by
# `reset --hard` or `checkout -- .` were never objects, so there is nothing to recover from — not by
# us, not by the client, not by a support request.
#
#   BLOCKED when the tree is dirty:
#     git reset --hard          discards every uncommitted change
#     git checkout -- <path>    the same, per path, and `.` is every path
#     git restore <path>        the modern spelling of the same thing
#     git clean -fd             deletes untracked files, which is where a new file lives
#     git stash drop / clear    the stash is the one place work is hidden rather than lost
#
#   BLOCKED unconditionally:
#     git filter-branch, git filter-repo      rewrites every commit; every open review is invalidated
#     git update-ref -d, git branch -D        deletes a ref, which is how a branch stops existing
#
# A CLEAN TREE PASSES. `git reset --hard` on a tree with nothing to lose is an ordinary way to move
# a branch, and blocking it would make this a guard that is wrong most of the times it fires.
#
# The reason this blocks rather than advises: an advisory arrives *after* the work is gone. There is
# no second chance and no partial recovery, so the only useful moment is before.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/gitfacts.sh
. "${HERE}/lib/gitfacts.sh" 2>/dev/null || true

input="$(cat 2>/dev/null || true)"
cmd=""; cwd=""
if command -v jq >/dev/null 2>&1; then
  cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
  cwd="$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null || true)"
fi
[ -n "$cmd" ] || { audit_record history-guard PreToolUse SKIPPED "no command"; exit 0; }

refuse() {
  { echo "history-guard: BLOCKED — $1"
    shift
    [ $# -gt 0 ] && printf '%s\n' "$@"
  } >&2
  audit_record history-guard PreToolUse BLOCKED "$1"
  exit 2
}

# --- unconditional: rewriting or deleting history ---------------------------------------------
if printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+(filter-branch|filter-repo)([[:space:]]|$)'; then
  refuse "a history rewrite." \
    "Every commit gets a new hash, so every open review, every approval bound to a revision and" \
    "every branch somebody else has is invalidated at once." \
    "If history genuinely must be rewritten, that is a decision a person makes with the team, on a" \
    "schedule, not a step inside a ticket."
fi
if printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+update-ref[[:space:]]+-d|(^|[;&|[:space:]])git[[:space:]]+branch[[:space:]]+(-D|--delete[[:space:]]+--force)'; then
  refuse "deleting a ref." \
    "A branch is the only name pointing at that work. Deleting the name does not delete the commits," \
    "but nothing else knows where they are, and in a client's repository nobody will go looking." \
    "If the branch is genuinely finished, it is deleted by whoever merged it, after the merge."
fi

# --- conditional: destroying what is not committed ---------------------------------------------
destructive=""
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+reset[[:space:]]+(--hard|--merge|--keep)' \
  && destructive="git reset --hard"
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+checkout[[:space:]]+(--[[:space:]]|\.)' \
  && destructive="git checkout --"
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+restore([[:space:]]|$)' \
  && ! printf '%s' "$cmd" | grep -Eq -- '--staged' \
  && destructive="git restore"
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+clean[[:space:]]+.*-[a-z]*[fd]' \
  && destructive="git clean"
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+stash[[:space:]]+(drop|clear)' \
  && destructive="git stash drop"

[ -z "$destructive" ] && { audit_record history-guard PreToolUse SKIPPED "not a destructive operation"; exit 0; }

root=""
command -v git_root >/dev/null 2>&1 && root="$(git_root "${cwd:-$PWD}")"
if [ -z "$root" ]; then
  # No worktree resolved, so the tree's state is unknown — and unknown is not clean. This is the
  # one place in this file that refuses without evidence, because the evidence it would need is the
  # thing it cannot get, and the cost of being wrong is unrecoverable.
  refuse "$destructive, and the worktree could not be resolved to check whether anything would be lost." \
    "An unknown state is not an empty one. Run it from inside the worktree, or commit first."
fi
cd "$root" || exit 0

dirty="$(git status --porcelain 2>/dev/null || true)"
if [ -z "$dirty" ]; then
  audit_record history-guard PreToolUse ALLOWED "$destructive on a clean tree"
  exit 0
fi

# `grep -c` prints its count and *also* exits 1 when that count is zero, so `|| echo 0` appends a
# second line rather than supplying a missing one: with no untracked files `untracked` became the
# two-line string "0\n0", and the `-gt` below failed to parse it. The block still happened — the
# exit 2 at the end is unconditional — but the hook announced itself with a shell error, and the
# "N of them are untracked" line was dropped by the failed test rather than by being untrue.
# grep -c always prints exactly one number, so the fallback only ever had the count to discard.
count="$(printf '%s\n' "$dirty" | grep -c . || true)"
untracked="$(printf '%s\n' "$dirty" | grep -c '^??' || true)"

{
  echo "history-guard: BLOCKED — ${destructive} with ${count} uncommitted change(s) in the tree."
  printf '%s\n' "$dirty" | head -n 8 | sed 's/^/    /'
  [ "$count" -gt 8 ] && echo "    … and $((count - 8)) more"
  echo
  [ "${untracked:-0}" -gt 0 ] && echo "  ${untracked} of them are untracked — a new file exists in no object and nowhere else."
  echo "  Git keeps no record of this operation. A bad commit is recoverable from the reflog and a"
  echo "  bad merge is revertible; changes discarded here were never objects, so there is nothing to"
  echo "  recover from — not by you, not by the client."
  echo
  echo "  If the tree is confusing, capture it first and then decide:"
  echo "      git stash push --include-untracked -m 'before reset'"
  echo "      git add -A && git commit -m 'wip: state before reset'"
  echo "  Both are undoable. This is not."
} >&2

audit_record history-guard PreToolUse BLOCKED "${destructive} with ${count} uncommitted change(s)"
exit 2
