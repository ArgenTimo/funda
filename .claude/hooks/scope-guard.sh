#!/usr/bin/env bash
#
# scope-guard.sh — PreToolUse hook for Edit / Write / MultiEdit.
#
# Two rules, both about where a write may land:
#
#   1. Protected paths are never written: CI configuration, .git/config, .env* (except the
#      committed `.env.example`, which holds names and never values), the Claude settings file,
#      the hooks themselves, and the harness's own state under .ai-worker/. A guard that can
#      rewrite its own rules is not a guard — and the project profile IS a rule: it names the
#      commands stop-verify runs, so a session that could set `test: "true"` could switch the
#      gate off without touching a hook.
#      CI config is writable ONLY when AI_WORKER_MODE=ci-bootstrap; the profile, protected-paths
#      and the invariants config ONLY when AI_WORKER_MODE=bootstrap. Both are set by a human who
#      starts the session that way, never by the session itself.
#   2. A write must land inside the current worktree. The `deny` globs in settings.json cover the
#      common spellings; this hook resolves the actual path, which is what a symlink or a `../`
#      escape defeats.
#
# Extra protected paths per project come from .ai-worker/protected-paths.txt (one glob
# per line) — written by project-bootstrap from the console configuration.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"

field() {
  local v="" key
  if command -v jq >/dev/null 2>&1; then
    v="$(printf '%s' "$input" | jq -r "$1 // empty" 2>/dev/null || true)"
  else
    # Without jq this guard used to see an empty path and ALLOW every write. A plain-text read of a
    # top-level string field is crude, and it is far better than reading nothing.
    key="${1##*.}"
    v="$(printf '%s' "$input" | sed -n "s/.*\"${key}\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" | head -n1)"
  fi
  printf '%s' "$v"
}

target="$(field '.tool_input.file_path')"
[ -z "$target" ] && target="$(field '.tool_input.path')"
[ -z "$target" ] && exit 0

cwd="$(field '.cwd')"; [ -z "$cwd" ] && cwd="$PWD"
case "$target" in
  /*) abs="$target" ;;
  *)  abs="${cwd%/}/${target}" ;;
esac
# Normalise without requiring the file to exist.
abs="$(cd "$(dirname "$abs")" 2>/dev/null && printf '%s/%s' "$(pwd -P)" "$(basename "$abs")" || printf '%s' "$abs")"

root="$(cd "$cwd" 2>/dev/null && git rev-parse --show-toplevel 2>/dev/null || true)"
[ -z "$root" ] && root="${CLAUDE_PROJECT_DIR:-$cwd}"
root="$(cd "$root" 2>/dev/null && pwd -P || printf '%s' "$root")"

rel="${abs#"$root"/}"

block() { audit_record scope-guard PreToolUse BLOCKED "$1"
  { echo "scope-guard: BLOCKED — $1"; shift; [ $# -gt 0 ] && printf '%s\n' "$@"; } >&2; exit 2; }

# --- 2. inside the worktree ---------------------------------------------------
# One exception: Claude Code's own memory notes (~/.claude/projects/<project>/memory/*.md). They are
# the session's notebook, not the product, and refusing them made the session lose decisions between
# conversations. Markdown only, and only under that directory — never settings, never another file.
home_real="$(cd "${HOME:-/nonexistent}" 2>/dev/null && pwd -P || printf '%s' "${HOME:-/nonexistent}")"
case "$abs" in
  "$home_real"/.claude/projects/*/memory/*.md)
    case "$abs" in *..*) ;; *) audit_record scope-guard PreToolUse ALLOWED "claude memory note"; exit 0 ;; esac ;;
esac
case "$abs" in
  "$root"/*) : ;;
  *) block "a write outside the worktree: ${abs}" \
           "The worktree is ${root}. Work stays inside the branch this task owns." ;;
esac

# --- 1. protected paths -------------------------------------------------------
mode="${AI_WORKER_MODE:-}"
protected_ci=0
case "$rel" in
  .github/workflows/*|.gitlab-ci.yml|.circleci/*|azure-pipelines.yml|Jenkinsfile|.woodpecker/*|.drone.yml)
    protected_ci=1 ;;
esac
if [ "$protected_ci" = "1" ] && [ "$mode" != "ci-bootstrap" ]; then
  block "a write to CI configuration (${rel})." \
        "Changing the pipeline changes what 'verified' means. CI edits happen only in" \
        "ci-bootstrap mode, where the whole diff is checked to contain nothing else."
fi

case "$rel" in
  .env.example|*/.env.example) : ;;   # names only, no values: the one env file meant to be committed
  .git/config|.git/hooks/*|.env|.env.*|*/.env|*/.env.*|\
  .claude/settings.json|.claude/settings.local.json|.claude/hooks/*)
    block "a write to a protected path (${rel})." \
          "See .claude/settings.README.md for why this one is protected." ;;
esac

# --- the harness's own state ---------------------------------------------------
# Written by a bootstrap a human started, read by every gate. Everything else under .ai-worker/ is
# shipped (templates, tools, the manifest) or derived (capabilities, routing), and none of it is a
# session's to change mid-task.
case "$rel" in
  .ai-worker/onboarding-questions.yml|.ai-worker/capabilities.yml|.ai-worker/change-routing.yml) : ;;
  .ai-worker/project-profile.yml|.ai-worker/protected-paths.txt|.ai-worker/funda-invariants.json)
    [ "$mode" = "bootstrap" ] || block "a write to the harness configuration (${rel})." \
      "This file decides what the gates run and what they refuse. It changes only in a session a" \
      "human started with AI_WORKER_MODE=bootstrap. Propose the change in your report instead." ;;
  .ai-worker/*)
    block "a write to the installed harness (${rel})." \
          "Templates, tools and the install manifest ship with the harness; see .ai-worker/README.md." ;;
esac

# --- per-project additions ----------------------------------------------------
extra="${root}/.ai-worker/protected-paths.txt"
[ -f "$extra" ] || extra="${CLAUDE_PROJECT_DIR:-$root}/.ai-worker/protected-paths.txt"
if [ -f "$extra" ]; then
  while IFS= read -r glob; do
    case "$glob" in ''|\#*) continue ;; esac
    # shellcheck disable=SC2254
    case "$rel" in
      $glob) block "a write to a project-protected path (${rel})." \
                   "Listed in .ai-worker/protected-paths.txt." ;;
    esac
  done < "$extra"
fi
audit_record scope-guard PreToolUse ALLOWED "write permitted"
exit 0
