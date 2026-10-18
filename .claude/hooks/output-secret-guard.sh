#!/usr/bin/env bash
#
# output-secret-guard.sh — PostToolUse on Bash. Did that command print a credential?
#
# `secret-scan.sh` guards the staged diff, which is the path a secret takes into the repository.
# This guards a different one, and until now nothing did: a command whose **output** contains a
# credential puts it in the transcript, and the transcript is stored, summarised, and read by
# whoever reviews the run.
#
# The ways this happens are ordinary rather than careless:
#
#   - `cat` on a config file that turns out to hold a live value;
#   - a curl that fails and echoes the request headers, `Authorization` included;
#   - a framework's debug page or stack trace rendering its settings;
#   - a CI tool printing a resolved environment;
#   - `git remote -v` on a remote with a token in the URL.
#
# IT CANNOT UNSEE ANYTHING, and that shapes everything below. PostToolUse runs after the command;
# the output already exists. So the value of this hook is entirely in what happens **next** — the
# session is told to treat the value as compromised and rotate it, rather than finishing the run
# with a credential sitting in a record nobody will re-read.
#
# It never prints the match. A guard that quoted the secret to warn about the secret would have
# copied it into a second place, which is the failure it exists to report.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
output=""; cmd=""
if command -v jq >/dev/null 2>&1; then
  cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
  # The result lands under different keys depending on the shape of the response; take whichever
  # is a string, because missing the output means this check silently never runs.
  output="$(printf '%s' "$input" | jq -r '
    [(.tool_response.stdout? // empty), (.tool_response.stderr? // empty),
     (.tool_response.output? // empty), (.tool_response? | strings)] | map(select(. != null)) | join("\n")
  ' 2>/dev/null || true)"
fi

if [ -z "$output" ]; then
  audit_record output-secret-guard PostToolUse SKIPPED "no command output in the payload"
  exit 0
fi

# Shapes rather than entropy. A high-entropy string is a hash, a uuid, a minified bundle and a
# checksum far more often than it is a credential, and a guard that fires on all of those is one
# that gets removed the same week. Each pattern below names a real issuer's format.
#: One alternation per issuer, on one line each, assembled with a separator. Written this way
#: because the first version laid the alternation out over several indented lines for readability
#: and `grep -E` read the newlines and leading spaces as part of the patterns — three of the four
#: credential shapes it was written to catch did not match, and the negative controls all passed,
#: which is what a broken detector looks like from the outside.
PATTERNS='sk-ant-[A-Za-z0-9_-]{20,}'
PATTERNS="${PATTERNS}|sk-[A-Za-z0-9]{32,}"
PATTERNS="${PATTERNS}|gh[pousr]_[A-Za-z0-9]{30,}"
PATTERNS="${PATTERNS}|github_pat_[A-Za-z0-9_]{50,}"
PATTERNS="${PATTERNS}|glpat-[A-Za-z0-9_-]{20,}"
PATTERNS="${PATTERNS}|xox[baprs]-[A-Za-z0-9-]{10,}"
PATTERNS="${PATTERNS}|AKIA[0-9A-Z]{16}"
PATTERNS="${PATTERNS}|AIza[0-9A-Za-z_-]{35}"
PATTERNS="${PATTERNS}|-----BEGIN[A-Z ]*PRIVATE KEY-----"
PATTERNS="${PATTERNS}|eyJ[A-Za-z0-9_-]{10,}[.]eyJ[A-Za-z0-9_-]{10,}[.][A-Za-z0-9_-]{10,}"
PATTERNS="${PATTERNS}|(postgres|postgresql|mysql|mongodb|redis|amqp)://[^:@[:space:]\"]+:[^@[:space:]\"]+@"
PATTERNS="${PATTERNS}|[Aa]uthorization:[[:space:]]*(Bearer|Basic|token)[[:space:]]+[A-Za-z0-9._~+/=-]{16,}"

# Only the first few characters are kept, so this pipeline never holds a whole credential either.
hits="$(printf '%s' "$output" | grep -oaE "$PATTERNS" 2>/dev/null \
        | sed -E 's/^(.{0,12}).*/\1…/' | sort -u | head -n 5 || true)"

if [ -z "$hits" ]; then
  audit_record output-secret-guard PostToolUse ALLOWED "no credential shape in the output"
  exit 0
fi

count="$(printf '%s\n' "$hits" | grep -c . || echo 0)"

{
  echo "output-secret-guard: that command printed ${count} value(s) shaped like a credential."
  echo
  # Prefixes only. Enough to say which kind of credential it is; not enough to be one.
  printf '%s\n' "$hits" | sed 's/^/  /'
  echo
  echo "The output is already in this session's transcript, which is stored and read later. This"
  echo "hook runs after the command and cannot undo that."
  echo
  echo "  1. Treat every value above as compromised and rotate it. Removing it from a file is not"
  echo "     enough — it exists in the record of this run."
  echo "  2. Do not re-print it, do not copy it into a file, and do not pass it to another command."
  echo "  3. Re-run whatever you needed without the secret: read the key names rather than the"
  echo "     values, or query the service for what you actually wanted to know."
  echo
  echo "If these are deliberately fake fixtures, say so in the report and give them an obviously"
  echo "fake shape so this fires on the real thing instead."
} >&2

# The command that produced it is recorded, and the value never is. Which command leaks is the
# actionable half; the value would make this log the second place the secret lives.
audit_record output-secret-guard PostToolUse ADVISED \
  "${count} credential shape(s) in the output of: $(printf '%s' "$cmd" | cut -c1-60)"
exit 0
