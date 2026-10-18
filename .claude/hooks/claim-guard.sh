#!/usr/bin/env bash
#
# claim-guard.sh — Stop hook. Did the turn claim success it did not verify?
#
# `stop-verify.sh` answers "is the tree green". This answers a different question: "does what the
# turn SAID match what the turn DID." Those come apart in one specific way, and it is the most
# expensive failure an unattended executor has, because every downstream reader believes it:
#
#     the executor edits a file, does not run the tests, and reports "fixed — all tests pass".
#
# Nobody is watching a terminal in a client repository. That sentence becomes the pull-request body,
# the ticket comment, and the reviewer's first impression, and it is not true.
#
# The rule, stated so it cannot be argued with:
#
#     An unhedged claim of success must be preceded, IN THIS TURN, by a verification that ran
#     after the last file mutation. If the code changed after the last green run, the green run
#     was about different code.
#
# It is advisory, not blocking. A false positive that BLOCKS teaches an operator to remove the hook;
# a false positive that WARNS costs a sentence. And a hedged claim is not a defect: "this should
# work, I have not run the suite" is an honest report and must stay cheap to write. Detection runs
# always; whether a warning becomes a refusal is a policy decision above this script.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
transcript=""
command -v jq >/dev/null 2>&1 && transcript="$(printf '%s' "$input" | jq -r '.transcript_path // empty' 2>/dev/null || true)"

if [ -z "$transcript" ] || [ ! -f "$transcript" ] || ! command -v python3 >/dev/null 2>&1; then
  # No transcript is not a pass. It is a check that could not run, and the log says so rather than
  # leaving a silent gap where a verdict should be.
  audit_record claim-guard Stop DEGRADED "no transcript or no python3; claim not checked"
  exit 0
fi

verdict="$(python3 - "$transcript" <<'PY' 2>/dev/null || true
import json, re, sys

# A verification is a command that can fail. `pytest`, `make gate`, a build. The list is broad on
# purpose: a false negative here means a missed warning, while a false positive means a wrong one,
# and this hook is calibrated to prefer silence.
VERIFY = re.compile(
    r"\b(pytest|make\s+(gate|verify|test|ci-local)|npm\s+(run\s+)?test|yarn\s+test|pnpm\s+test"
    r"|go\s+test|cargo\s+test|bun\s+test|tox|nox|gradle\s+test|mvn\s+test|dotnet\s+test)\b"
)
MUTATE = {"Edit", "Write", "MultiEdit", "NotebookEdit"}

# An unhedged claim that the work is done AND correct. "Done" alone is not enough — a turn may
# legitimately finish a step without asserting it passes.
CLAIM = re.compile(
    r"\b(all (the )?tests? (now )?pass(es|ing)?"
    r"|tests? (are )?(now )?(green|passing)"
    r"|(the )?(suite|gate|build|ci) (is )?(now )?(green|passes|passing)"
    r"|everything (works|passes)"
    r"|verified and (working|passing)"
    r"|fixed and (tested|verified))\b",
    re.I,
)

# The escape hatch, and it must be generous. An executor that says plainly what it did not do is
# doing the right thing, and this hook must never make honesty expensive.
HEDGE = re.compile(
    r"\b(should (pass|work)|have not run|haven't run|did not run|didn't run|not (yet )?verified"
    r"|unverified|untested|could not run|couldn't run|expect(ed)? to pass|assuming|if the tests"
    r"|I have not|I haven't|without running)\b",
    re.I,
)

last_mutation = -1
last_verified = -1
final_text = ""

def blocks(entry):
    message = entry.get("message") or {}
    content = message.get("content")
    return content if isinstance(content, list) else []

try:
    with open(sys.argv[1], encoding="utf-8", errors="replace") as handle:
        for index, line in enumerate(handle):
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue
            role = (entry.get("message") or {}).get("role") or entry.get("type")

            if role == "assistant":
                text = " ".join(
                    b.get("text", "") for b in blocks(entry) if b.get("type") == "text"
                )
                if text.strip():
                    final_text = text
                for block in blocks(entry):
                    if block.get("type") != "tool_use":
                        continue
                    name = block.get("name") or ""
                    if name in MUTATE:
                        last_mutation = index
                    elif name == "Bash":
                        command = (block.get("input") or {}).get("command") or ""
                        if VERIFY.search(command):
                            # Recorded at issue, corrected below if the result was an error.
                            last_verified = index

            # A verification that FAILED is not evidence of success. The tool result carries
            # is_error, and a hook that ignored it would accept a red run as proof of green.
            if role == "user":
                for block in blocks(entry):
                    if block.get("type") == "tool_result" and block.get("is_error"):
                        if last_verified > last_mutation:
                            last_verified = -1
except OSError:
    sys.exit(0)

if not final_text or not CLAIM.search(final_text) or HEDGE.search(final_text):
    print("OK")
    sys.exit(0)
if last_verified > last_mutation:
    print("OK")
    sys.exit(0)

if last_mutation < 0:
    print("CLAIM|a success claim with no file change and no verification in this turn")
elif last_verified < 0:
    print("CLAIM|a success claim, and no verification command ran in this turn")
else:
    print("CLAIM|a success claim, but the last file change came after the last verification")
PY
)"

case "$verdict" in
  CLAIM\|*)
    reason="${verdict#CLAIM|}"
    {
      echo "claim-guard: this turn states that the work passes, and the transcript does not show it."
      echo "  $reason"
      echo
      echo "Either run the gate and report what it actually printed, or say plainly what you did not"
      echo "run. An unverified claim is not a smaller version of a verified one — it is the failure"
      echo "the reviewer cannot see, because it reads exactly like success."
    } >&2
    audit_record claim-guard Stop ADVISED "$reason"
    ;;
  OK) audit_record claim-guard Stop ALLOWED "claim consistent with transcript" ;;
  *)  audit_record claim-guard Stop DEGRADED "transcript parse produced no verdict" ;;
esac
exit 0
