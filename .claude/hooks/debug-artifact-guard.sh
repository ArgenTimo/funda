#!/usr/bin/env bash
#
# debug-artifact-guard.sh — PreToolUse on `git commit`. What is in the staged diff that should not
# be committed.
#
# `reviewer.md` lists "a debug artifact" among the things that block a review, and until now nothing
# detected one. A reviewer reading a diff finds them by attention, which is the resource this whole
# harness exists to spend elsewhere.
#
# Three classes, and the third is the one worth building this for.
#
#   1. CONFLICT MARKERS. A file with `<<<<<<<` in it was committed mid-merge. In a language with a
#      parser this fails loudly; in Markdown, YAML, JSON5 or a template it can be committed, pushed
#      and deployed while looking almost fine.
#
#   2. DEBUGGER STATEMENTS — `breakpoint()`, `pdb.set_trace()`, `debugger`, `binding.pry`. In a
#      headless run a breakpoint does not open a debugger. It waits for input from nobody, and the
#      run dies on a timeout that gets attributed to the model.
#
#   3. A FOCUSED TEST. `it.only`, `describe.only`, `fdescribe`, `fit`, `test.only` — one of these
#      silently disables **every other test in the file**, and the suite reports green because the
#      one remaining test passed. This is the most dangerous line in the list precisely because
#      every gate agrees with it, and it is invisible in a diff that added one word.
#
# The first two BLOCK. The third blocks too, and that is deliberate: it is the only one that makes
# other checks lie, so an advisory warning would be a warning printed beside a green suite.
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
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit([[:space:]]|$)' \
  || { audit_record debug-artifact-guard PreToolUse SKIPPED "not a git commit"; exit 0; }

root=""
command -v git_root >/dev/null 2>&1 && root="$(git_root "${cwd:-$PWD}")"
[ -n "$root" ] || { audit_record debug-artifact-guard PreToolUse DEGRADED "no worktree resolved"; exit 0; }
cd "$root" || exit 0

staged="$(git diff --cached --name-only --diff-filter=ACMR 2>/dev/null || true)"
[ -z "$staged" ] && { audit_record debug-artifact-guard PreToolUse SKIPPED "nothing staged"; exit 0; }

# Added lines only. A file that already contained a marker before this change is somebody else's
# problem, and blocking on it would block every commit that touches the file — which is how a guard
# gets removed by the person who did nothing wrong.
#
# Selected with awk rather than grep. This harness is installed on machines whose
# `grep` may be GNU, BSD, busybox or ugrep, and they disagree about how a `+` is escaped in a basic
# regular expression: `grep -v '^\+\+\+'` is a syntax error under ugrep, which made this variable
# empty and every check below pass on every input. A detector that finds nothing looks exactly like
# a clean diff, so the portability is not a nicety here.
added="$(git diff --cached --diff-filter=ACMR -U0 2>/dev/null \
         | awk '/^[+]/ && !/^[+][+][+]/' || true)"
[ -z "$added" ] && { audit_record debug-artifact-guard PreToolUse ALLOWED "no added lines"; exit 0; }

report=""
note() { report="${report}  - $1\n"; }

# --- 1. conflict markers ----------------------------------------------------------------------
if printf '%s' "$added" | grep -qE '^.(<{7}|>{7}|={7})( |$)'; then
  note "a merge conflict marker. In Markdown, YAML or a template this commits and deploys, looking almost fine"
fi

# --- 2. debugger statements -------------------------------------------------------------------
if printf '%s' "$added" | grep -qE '(breakpoint\(\)|pdb\.set_trace\(\)|ipdb\.set_trace\(\)|^.[[:space:]]*debugger[[:space:]]*;?$|binding\.pry|byebug|Debugger\.Break)'; then
  note "a debugger statement. In a headless run it opens nothing — it waits for input from nobody until the run dies on a timeout"
fi

# --- 3. a focused test ------------------------------------------------------------------------
# The one that makes every other check lie.
focused="$(printf '%s' "$added" | grep -oE '(\b(it|test|describe|context|suite)\.only\b|\bf(it|describe|test)\b|\.only\(|@pytest\.mark\.only|\bt\.Only\b)' | sort -u | head -n 3 || true)"
if [ -n "$focused" ]; then
  note "a focused test ($(printf '%s' "$focused" | tr '\n' ' ')): it disables every other test in its file, and the suite still reports green"
fi

# --- advisory: a newly skipped test -----------------------------------------------------------
# Not a block. Skipping a test is legitimate often enough, and it does not make anything else lie —
# a skipped test is counted as skipped, where a focused one makes the others vanish.
skipped=""
if printf '%s' "$added" | grep -qE '(@pytest\.mark\.skip|(it|test|describe)\.skip|\bx(it|describe|test)\b|t\.Skip\(|@Ignore\b)'; then
  skipped="yes"
fi

if [ -n "$report" ]; then
  {
    echo "debug-artifact-guard: BLOCKED — the staged diff adds:"
    printf "$report"
    echo
    echo "Each of these passes review by looking like nothing, and the third one makes the test"
    echo "suite agree with it. Remove them and stage again."
  } >&2
  audit_record debug-artifact-guard PreToolUse BLOCKED "$(printf "$report" | head -n1 | tr -d '\n')"
  exit 2
fi

if [ -n "$skipped" ]; then
  {
    echo "debug-artifact-guard (advisory): this diff adds a skipped test."
    echo "That is often right — an environmental failure, a case not yet supported. Two things make"
    echo "it right rather than convenient: the skip carries a condition or a reason, and the report"
    echo "says a test was disabled. A suite that is green with a test switched off is not the same"
    echo "green as one where it ran."
  } >&2
  audit_record debug-artifact-guard PreToolUse ADVISED "a newly skipped test"
  exit 0
fi

audit_record debug-artifact-guard PreToolUse ALLOWED "no debug artifact in the staged diff"
exit 0
