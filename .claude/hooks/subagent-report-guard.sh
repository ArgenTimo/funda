#!/usr/bin/env bash
#
# subagent-report-guard.sh — SubagentStop. Did the subagent answer in the shape it was asked for?
#
# `.claude/agents/reviewer.md` and `arbiter.md` state a field list, and the service reads those
# reports back by field name. A subagent that answered in prose instead is not a smaller version of
# the right answer: the fields are absent, the parse yields nothing, and the parent agent — which
# cannot see the difference between "reviewed and found nothing" and "did not report" — carries on.
#
# So the check is narrow and mechanical. For each agent that declares required fields, if this
# subagent's final message looks like that agent's work, every declared field has to appear.
#
# WHAT IT CANNOT DO, stated so nobody reads more into a green result. It cannot know which agent
# ran: SubagentStop does not name it, so the shape is inferred from the report itself, and a report
# resembling nothing is passed rather than guessed at. It checks that a field is *present*, not that
# its value is true — `verdict: clean` on an unrun suite is a lie this hook cannot see, and
# `not_assessable` is where a reviewer is supposed to admit that.
#
# Advisory. The subagent has already stopped; there is nothing left to prevent, only something to
# say before the parent believes it.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
transcript=""
command -v jq >/dev/null 2>&1 && transcript="$(printf '%s' "$input" | jq -r '.transcript_path // empty' 2>/dev/null || true)"

if [ -z "$transcript" ] || [ ! -f "$transcript" ] || ! command -v python3 >/dev/null 2>&1; then
  audit_record subagent-report-guard SubagentStop DEGRADED "no transcript or no python3"
  exit 0
fi

verdict="$(python3 - "$transcript" <<'PY' 2>/dev/null || true
import json
import sys

#: What each report must carry, and the marker that says which report this is. The marker is a
#: field only that agent emits, so a message resembling neither is left alone rather than judged
#: against a contract it was never given.
CONTRACTS = {
    "review": ("verdict", ["reviewed_sha", "criteria", "test_run", "findings", "verdict",
                           "not_assessable"]),
    "arbitration": ("undecidable", ["decision_id", "chosen", "confidence", "basis",
                                    "consequences_if_wrong", "undecidable", "question_for_human"]),
    # Funda: the owner's stand-in. Its report becomes the "how to check it" half of the owner's
    # report, so a missing `not_walked` would let an unwalked flow read as a checked one.
    "product walk": ("walked_revision", ["walked_revision", "flows", "criteria", "observations",
                                         "not_walked"]),
}

final = ""
try:
    with open(sys.argv[1], encoding="utf-8", errors="replace") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue
            message = entry.get("message") or {}
            if (message.get("role") or entry.get("type")) != "assistant":
                continue
            content = message.get("content")
            if not isinstance(content, list):
                continue
            text = " ".join(b.get("text", "") for b in content if b.get("type") == "text")
            if text.strip():
                final = text
except OSError:
    sys.exit(0)

if not final:
    print("NONE|the subagent stopped without a final message")
    sys.exit(0)

for kind, (marker, required) in CONTRACTS.items():
    if f'"{marker}"' not in final:
        continue
    missing = [field for field in required if f'"{field}"' not in final]
    print(f"MISSING|{kind}|{','.join(missing)}" if missing else f"OK|{kind}")
    sys.exit(0)

print("UNKNOWN|the report matches no declared contract")
PY
)"

case "$verdict" in
  OK\|*)
    audit_record subagent-report-guard SubagentStop ALLOWED "${verdict#OK|} report complete" ;;
  MISSING\|*)
    rest="${verdict#MISSING|}"; kind="${rest%%|*}"; missing="${rest#*|}"
    {
      echo "subagent-report-guard: the ${kind} report is missing declared fields: ${missing}"
      echo
      echo "The service reads this report back by field name. An absent field is not a shorter"
      echo "answer, it is an unreadable one — and the parent cannot tell that apart from a report"
      echo "that had nothing to say."
    } >&2
    audit_record subagent-report-guard SubagentStop ADVISED "${kind} missing: ${missing}" ;;
  NONE\|*)
    echo "subagent-report-guard: the subagent stopped without a final message." >&2
    audit_record subagent-report-guard SubagentStop ADVISED "no final message" ;;
  *)
    # Not every subagent is a reviewer or an arbiter, and guessing a contract for a general-purpose
    # one would produce a warning about a shape nobody asked for.
    audit_record subagent-report-guard SubagentStop SKIPPED "no declared contract matches" ;;
esac
exit 0
