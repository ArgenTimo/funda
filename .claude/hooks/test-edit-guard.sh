#!/usr/bin/env bash
#
# test-edit-guard.sh — PreToolUse on Edit / Write / MultiEdit against a test file.
#
# The `fix-versus-muffling` signal, made mechanical. An executor is told a test fails; it edits the
# test; the gate goes green. Every downstream check agrees, because the suite was the thing that
# changed, and the diff is short and plausible.
#
# This is the hardest class for a pipeline to catch and the easiest to see coming, because it has a
# shape: **a test file edited in the same turn as the code it covers**, or a test file edited
# alone while a suite is red.
#
# IT DOES NOT BLOCK, and that is not timidity. Editing a test is the correct change often enough
# that refusing would be wrong most of the time it fired, and a guard wrong most of the time is one
# a session learns to route around. What it does is make the moment legible: it names the assertion
# that is about to change, and asks the one question that separates a repair from a suppression.
#
# It also stays quiet about the ordinary case — a new test file, or a test edited when nothing else
# was touched — because a warning on every test edit is a warning nobody reads by the third one.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/gitfacts.sh
. "${HERE}/lib/gitfacts.sh" 2>/dev/null || true

input="$(cat 2>/dev/null || true)"
path=""; old=""
if command -v jq >/dev/null 2>&1; then
  path="$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // empty' 2>/dev/null || true)"
  old="$(printf '%s' "$input" | jq -r '.tool_input.old_string // empty' 2>/dev/null || true)"
fi
[ -n "$path" ] || { audit_record test-edit-guard PreToolUse SKIPPED "no path in the payload"; exit 0; }

# Is it a test? Deliberately broad across ecosystems — a false "this is a test" costs a sentence,
# and missing one costs the whole reason this exists.
#
# Name patterns match the BASENAME and directory patterns match the path, which is not pedantry: a
# pattern like `*test_*.py` applied to a full path matches `/home/x/latest_project/src/export.py`,
# so an ordinary source file in a directory whose name happens to contain "test" was being treated
# as a test. That is how a guard starts speaking about files it has no business commenting on.
is_test() {
  local full="$1" base; base="$(basename "$full")"
  case "$base" in
    test_*.py|*_test.py|*.test.ts|*.test.js|*.test.tsx|*.test.jsx     |*.spec.ts|*.spec.js|*.spec.tsx|*_test.go|*Test.java|*Tests.cs|*_spec.rb|*_test.rb) return 0 ;;
  esac
  case "$full" in
    */tests/*|*/test/*|*/__tests__/*|*/spec/*) return 0 ;;
  esac
  return 1
}

is_test "$path" || { audit_record test-edit-guard PreToolUse SKIPPED "not a test file"; exit 0; }

# A new file is new coverage, not a weakened assertion. Silence is right here.
[ -f "$path" ] || { audit_record test-edit-guard PreToolUse ALLOWED "new test file"; exit 0; }

# The case worth speaking about: a test changing in the same turn as non-test source. Anything else
# is an ordinary test edit, and saying so every time is how a guard becomes furniture.
non_test_changed=0
if command -v git_changed_files >/dev/null 2>&1; then
  while IFS= read -r changed; do
    [ -z "$changed" ] && continue
    if is_test "$changed"; then continue; fi
    case "$changed" in
      # Configuration and prose are not the code a test covers, so changing them beside a test says
      # nothing about whether an assertion was weakened.
      *.md|*.txt|*.rst|*.json|*.lock|*.toml|*.cfg|*.ini|*.yaml|*.yml) ;;
      *) non_test_changed=1 ;;
    esac
  done < <(cd "$(dirname "$path")" 2>/dev/null && git_changed_files 2>/dev/null || true)
fi

if [ "$non_test_changed" = "0" ]; then
  audit_record test-edit-guard PreToolUse ALLOWED "test edit, no source change in this turn"
  exit 0
fi

{
  echo "test-edit-guard: a test and the code it covers are both changing in this turn."
  echo "  ${path}"
  # The removed text is the most useful thing to show, because a suppression is usually a deletion:
  # an assertion narrowed, a case dropped, a parametrisation trimmed.
  if [ -n "$old" ]; then
    echo
    echo "  the text being replaced:"
    printf '%s\n' "$old" | head -n 6 | sed 's/^/    /'
  fi
  echo
  echo "That is often the right change. The question that tells the two apart:"
  echo "    What would now fail if the defect came back?"
  echo "A repair names something — an assertion, a constraint, a type. A suppression names the code"
  echo "you just edited. If the failing input is no longer an input, the question was withdrawn"
  echo "rather than answered; say so in the pull request rather than letting a green gate imply"
  echo "otherwise. See the fix-versus-muffling skill."
} >&2

audit_record test-edit-guard PreToolUse ADVISED "test and source changed together: $(basename "$path")"
exit 0
