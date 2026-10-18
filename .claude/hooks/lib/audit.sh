#!/usr/bin/env bash
#
# audit.sh — the record that a guard ran, and what it decided.
#
# Sourced by every hook in this folder. It is not a guard itself; it answers a question none of them
# could answer before: *did the guard fire, and what did it say?*
#
# `check-harness.sh` proves a hook is registered, present and executable. That is a property of the
# repository at rest. It says nothing about a run: a hook whose interpreter is missing on the
# client's machine, whose `if` filter never matched, or which the platform quietly declined to load,
# is indistinguishable from a hook that ran and approved — and in a client repository, where nobody
# is watching a terminal, that difference stays invisible.
#
# One line per invocation, SKIPPED included. A log that records only refusals cannot prove a guard
# was alive during the run that mattered.
#
# Two rules, and the second is the one that is easy to get wrong.
#
#   1. Logging is best-effort. Every write is guarded and a failure to log NEVER changes what the
#      hook decides. A guard that stops blocking because a disk filled up has become the hazard it
#      was written to prevent.
#   2. The log is append-only and carries no payload. It records a decision and a reason, never the
#      command's arguments, never a diff, never a file's contents — those are where a credential
#      lives, and this file is read by humans and travels with a run.
#
# Format: one tab-separated record, so cut, awk and sort work without a parser.
#
#   ISO-8601   hook             event        decision   reason
#   2026-..Z   pre-push-guard   PreToolUse   BLOCKED    force-push
#
# `decision` is a closed vocabulary. Free text would mean neither a person nor a script could count
# anything, which is the argument design/06-agent-runtime.md makes for its own enums.
#
#   ALLOWED    the guard ran and found nothing to object to
#   BLOCKED    the guard refused the action
#   ADVISED    the guard emitted guidance without refusing
#   SKIPPED    the guard did not apply: wrong command, wrong file, nothing staged
#   DEGRADED   the guard could not do its whole job, and said so rather than passing silently

: "${AI_WORKER_AUDIT_LOG:=}"

audit_log_path() {
  if [ -n "$AI_WORKER_AUDIT_LOG" ]; then printf '%s' "$AI_WORKER_AUDIT_LOG"; return; fi
  # Beside the profile, which lives in the workspace and never in the client's repository, so a run
  # never leaves a log file in a diff somebody has to explain.
  local root="${CLAUDE_PROJECT_DIR:-.}"
  printf '%s' "${root}/.ai-worker/hook-audit.log"
}

# audit_record <hook> <event> <decision> [reason...]
audit_record() {
  local hook="$1" event="$2" decision="$3"; shift 3
  local reason="${*:-}"
  local path; path="$(audit_log_path)"
  local ts; ts="$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || echo unknown)"

  # One line, bounded, stripped of tabs so a record can never be split in two.
  reason="$(printf '%s' "$reason" | tr '\t\n' '  ' | cut -c1-200)"

  # Every failure path swallowed: see rule 1. A read-only parent, a full disk, a permission error —
  # none of them may reach the caller's exit status.
  { mkdir -p "$(dirname "$path")" 2>/dev/null &&
    printf '%s\t%s\t%s\t%s\t%s\n' "$ts" "$hook" "$event" "$decision" "$reason" >> "$path"
  } 2>/dev/null || true
  return 0
}
