#!/usr/bin/env bash
#
# remote-destructive-guard.sh — PreToolUse on the code-host commands that affect other people.
#
# Everything else in this folder guards the working tree and the repository. This guards the
# **shared** surface: a pull request somebody is reviewing, a release users have installed, a branch
# a colleague is working on, an issue that is somebody's record of a decision.
#
# Two things make this category different from the local ones.
#
# It is **not undoable by us**. A deleted release is gone from the registry with its download counts
# and its tag; a closed pull request loses the review thread's position; a deleted branch on the
# remote takes the only shared name for that work.
#
# And it is **visible to people who did not ask for it**. An executor that closes a pull request in
# a client's repository has done something the client sees, in their notifications, attributed to
# whoever's token was used.
#
# So the rule is narrow and absolute: **this harness may create and update; it may not delete, close,
# approve or release.** Those are decisions a person makes, and a person who can be asked.
#
# What is deliberately NOT here: `gh pr create`, `gh pr edit`, `gh pr comment`, `gh issue create`,
# `gh api` reads. Making and updating things is the job.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/cmdtext.sh
. "${HERE}/lib/cmdtext.sh"

input="$(cat 2>/dev/null || true)"
cmd=""
command -v jq >/dev/null 2>&1 && cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
[ -z "$cmd" ] && cmd="$(printf '%s' "$input" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -n1)"

# Any non-word character may precede it, not only a space. This gate required whitespace, so
# `bash -c "gh pr merge 1"` — where a quote sits immediately before `gh` — was dismissed here as
# "not a code-host command" and never reached a single check below. A cheap pre-filter is allowed
# to let too much through; it is not allowed to be the place a merge escapes.
printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_-])(gh|glab)([[:space:]]|$)' \
  || { audit_record remote-destructive-guard PreToolUse SKIPPED "not a code-host command"; exit 0; }

refuse() {
  { echo "remote-destructive-guard: BLOCKED — $1"; shift; printf '%s\n' "$@"; } >&2
  audit_record remote-destructive-guard PreToolUse BLOCKED "$1"
  exit 2
}

# --- approving your own work -------------------------------------------------------------------
# First because it is the one that looks most like progress. An approval is a person's judgement
# recorded against a revision; producing one from the same process that wrote the code makes the
# record say something nobody said.
if cmd_matches "$cmd" '(gh[[:space:]]+pr[[:space:]]+review|glab[[:space:]]+mr[[:space:]]+approve)'; then
  refuse "approving a pull request." \
    "An approval is a human judgement bound to a revision. This process wrote the code, so an" \
    "approval from it is a signature on its own work — and every gate downstream treats it as if" \
    "somebody had looked." \
    "Open it for review and report that it is waiting."
fi

# --- merging ------------------------------------------------------------------------------------
if cmd_matches "$cmd" '(gh[[:space:]]+pr[[:space:]]+merge|glab[[:space:]]+mr[[:space:]]+merge)'; then
  # `--admin` bypasses branch protection, which is the mechanism the whole arrangement rests on.
  if printf '%s' "$cmd" | grep -Eq -- '--admin|--squash-after|-y[[:space:]]*$'; then
    refuse "merging with branch protection bypassed." \
      "Branch protection is the mechanism outside this process that makes a merge safe. A merge" \
      "that steps around it is not a faster merge; it is an unreviewed one wearing the same word."
  fi
  refuse "merging a pull request." \
    "Merging is a decision about whether the work is wanted, not about whether it is finished." \
    "Report that it is ready and who has to look."
fi

# --- deletion -------------------------------------------------------------------------------
if cmd_matches "$cmd" '(gh|glab)[[:space:]]+(repo|project)[[:space:]]+(delete|archive)'; then
  refuse "deleting or archiving a repository." \
    "There is no version of a ticket that requires this."
fi
if cmd_matches "$cmd" '(gh[[:space:]]+release[[:space:]]+delete|glab[[:space:]]+release[[:space:]]+delete)'; then
  refuse "deleting a release." \
    "Users have that artefact installed. Deleting it breaks a build somewhere, silently, and the" \
    "download counts and the tag it carried do not come back." \
    "A bad release is superseded by a new one, never removed."
fi
if cmd_matches "$cmd" '(gh|glab)[[:space:]]+(pr|mr|issue)[[:space:]]+(close|delete)'; then
  refuse "closing or deleting a pull request or an issue." \
    "It is somebody's record of a decision, and closing it is visible to them, in their" \
    "notifications, attributed to whoever's token this is." \
    "If the work was superseded, say so in a comment and leave it to a person to close."
fi

# --- the API, where the verb is the whole story -------------------------------------------------
if cmd_matches "$cmd" 'gh[[:space:]]+api' && printf '%s' "$cmd" | grep -Eq -- '-X[[:space:]]*(DELETE|PUT)|--method[[:space:]]*(DELETE|PUT)'; then
  refuse "a DELETE or PUT through the raw API." \
    "The porcelain commands above are guarded by what they mean; a raw call is guarded by nothing," \
    "and PUT replaces rather than updates — a partial body silently clears every field it omits." \
    "Use the named command, or PATCH, or ask."
fi

# --- advisory: creating a release ---------------------------------------------------------------
# Not refused. Publishing is sometimes exactly the ticket. But it is the one creating operation
# whose audience is outside the team, and it should not happen without somebody noticing.
if cmd_matches "$cmd" '(gh[[:space:]]+release[[:space:]]+create|glab[[:space:]]+release[[:space:]]+create)'; then
  {
    echo "remote-destructive-guard (advisory): this publishes a release."
    echo "  Its audience is outside the team and it cannot be withdrawn — a bad release is"
    echo "  superseded, never removed. Make sure the report says a release was published, with its"
    echo "  tag, so it appears in the run record rather than only in the registry."
  } >&2
  audit_record remote-destructive-guard PreToolUse ADVISED "publishing a release"
  exit 0
fi

audit_record remote-destructive-guard PreToolUse ALLOWED "creates or updates only"
exit 0
