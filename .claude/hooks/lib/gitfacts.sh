#!/usr/bin/env bash
#
# gitfacts.sh — the facts about the tree, derived once and in one place.
#
# Every hook here needs some of the same handful: where the worktree is, what branch it is on, what
# the default branch is called, what changed. Each used to work that out for itself, and the
# derivations had quietly drifted apart — different fallbacks, different normalisation, and in one
# case a materially different answer.
#
# The duplication is not the problem. Two answers to one question is the problem: a guard that
# decides against a different default branch than the guard beside it is not stricter or looser, it
# is arbitrary, and which one is right depends on the repository it lands in.
#
# WHAT THIS DOES NOT DO. cline's harness computes these once per session and forwards them into
# every hook's payload, so every guard in a run sees one snapshot. We cannot: the payload is Claude
# Code's and we do not get to add fields to it. Nor would caching across hooks be right — a
# PreToolUse guard and a Stop guard are meant to see the tree at different moments, and a cache
# would make one of them answer about a tree that no longer exists. So the facts are derived per
# invocation, from one definition, and **recorded**, so that a divergence between two hooks in the
# same run is visible afterwards rather than invisible forever.
#
# Every function prints its answer on stdout and never exits the caller. A fact that cannot be
# determined prints nothing, and the caller decides what an unknown means — which is the whole
# point, because for one of them it means "block".

# git_root [<start-dir>] — the worktree the hook is reasoning about.
#
# Resolved with `pwd -P`, which only `scope-guard.sh` used to do and every caller needs: it is the
# containment check that suffers when a symlinked path is compared against an unresolved root.
git_root() {
  local start="${1:-$PWD}" root=""
  [ -d "$start" ] && root="$(cd "$start" 2>/dev/null && git rev-parse --show-toplevel 2>/dev/null || true)"
  [ -z "$root" ] && [ -n "${CLAUDE_PROJECT_DIR:-}" ] && root="$(cd "$CLAUDE_PROJECT_DIR" 2>/dev/null && git rev-parse --show-toplevel 2>/dev/null || true)"
  [ -z "$root" ] && return 0
  (cd "$root" 2>/dev/null && pwd -P) || printf '%s' "$root"
}

# git_branch — the checked-out branch, empty on a detached HEAD.
git_branch() {
  local b; b="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
  [ "$b" = "HEAD" ] && return 0     # detached: there is no branch, and saying "HEAD" pretends there is
  printf '%s' "$b"
}

#: The names a default branch is called when we cannot ask. Not a guess — a fail-closed set: when
#: the default is unknown, every one of these is treated as protected, because the cost of guessing
#: wrong is the first line of the non-negotiable list.
GITFACTS_DEFAULT_CANDIDATES="main master develop trunk"

# git_default_branch — the branch a pull request must go through, never around.
#
# Four steps, and the third is the one that was missing. `refs/remotes/origin/HEAD` is the right
# answer when it is set — and it is NOT set by an ordinary `git clone` unless the server offered it,
# nor by `git init`, so a guard resting on it alone has usually never run its primary check. It is
# unset in ai-worker's own repository today.
#
# Prints nothing when it cannot tell. An empty answer is not "main"; see git_default_is_certain.
git_default_branch() {
  local d
  d="$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's#^origin/##')"
  [ -n "$d" ] && { printf '%s' "$d"; return 0; }

  # Which of the usual names actually exists on the remote. Exactly one is an answer; two is not,
  # because a repository carrying both `main` and `master` is precisely where a guess does damage.
  local found="" name count=0
  for name in $GITFACTS_DEFAULT_CANDIDATES; do
    if git show-ref --verify --quiet "refs/remotes/origin/${name}" 2>/dev/null; then
      found="$name"; count=$((count + 1))
    fi
  done
  [ "$count" = "1" ] && { printf '%s' "$found"; return 0; }

  d="$(git config --get init.defaultBranch 2>/dev/null || true)"
  [ -n "$d" ] && { printf '%s' "$d"; return 0; }
  return 0
}

# git_default_is_certain — did the above actually determine it, or fall through?
#
# The distinction the old code erased. `[ -z "$default" ] && default="main"` turns "I do not know"
# into a confident wrong answer, and a guard cannot be stricter about something it believes it
# already knows.
git_default_is_certain() { [ -n "$(git_default_branch)" ]; }

# git_protected_branches — what must not be pushed to.
#
# The determined default when there is one; otherwise every candidate, because an unknown default
# has to fail closed. Blocking a push to `develop` in a repository whose default is `main` costs one
# explicit override; not blocking a push to `master` costs the invariant.
git_protected_branches() {
  local d; d="$(git_default_branch)"
  if [ -n "$d" ]; then printf '%s' "$d"; else printf '%s' "$GITFACTS_DEFAULT_CANDIDATES"; fi
}

# git_merge_base — the point this branch left the default line.
git_merge_base() {
  git merge-base HEAD origin/HEAD 2>/dev/null && return 0
  local name
  for name in $(git_protected_branches); do
    git merge-base HEAD "origin/${name}" 2>/dev/null && return 0
  done
  printf 'HEAD'
}

# git_changed_files — everything this turn touched: committed since the base, unstaged, and staged.
#
# All three, because a hook that looked only at the diff against the base would miss the file just
# written and not yet committed, which is the file the turn is actually about.
git_changed_files() {
  local base; base="$(git_merge_base)"
  { git diff --name-only --diff-filter=ACMR "${base}...HEAD" 2>/dev/null
    git diff --name-only --diff-filter=ACMR 2>/dev/null
    git diff --name-only --cached --diff-filter=ACMR 2>/dev/null
  } | sort -u
}

# git_facts_record <hook> <event> — write the observed facts to the audit log.
#
# This is what replaces the snapshot we cannot have. Two hooks in one run that disagree about the
# branch or the default leave two different lines, and the disagreement becomes a thing somebody can
# find rather than a thing nobody can.
git_facts_record() {
  command -v audit_record >/dev/null 2>&1 || return 0
  local certain="certain"; git_default_is_certain || certain="UNCERTAIN"
  audit_record "$1" "$2" ALLOWED \
    "facts: branch=$(git_branch) default=$(git_default_branch) (${certain}) root=$(git_root)"
}
