#!/usr/bin/env bash
#
# notification-record.sh — Notification. The session is waiting for a person who is not there.
#
# This is the ninth event and the one that looks least useful in an unattended harness, which is
# exactly backwards. A Notification means the session has stopped and is asking somebody something —
# a permission prompt, an idle timeout, a confirmation. In an interactive session that is a dialog
# box. In a headless run it is a **hang**: the process is alive, the clock is running, the model is
# not working, and nothing in the transcript says so, because the transcript is waiting too.
#
# From outside, that is indistinguishable from a hard problem being thought about. Runs have been
# killed on a timeout and reported as "the model got stuck" when what actually happened was a
# permission prompt nobody could answer.
#
# So: record it, with what was being asked, and say plainly what it means for a run with no operator.
# A permission prompt in an unattended run is a configuration defect — the grant should have been
# decided at install time — and naming it as one is what gets it fixed rather than waited out.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
message=""; title=""
if command -v jq >/dev/null 2>&1; then
  message="$(printf '%s' "$input" | jq -r '.message // empty' 2>/dev/null || true)"
  title="$(printf '%s' "$input" | jq -r '.title // empty' 2>/dev/null || true)"
fi

# One line, bounded, no payload: the same rule the audit library holds itself to, and it applies
# here for the same reason — a notification can quote a command, and a command can carry a value.
summary="$(printf '%s %s' "$title" "$message" | tr '\t\n' '  ' | cut -c1-120)"
[ -z "${summary// /}" ] && summary="(no message in the payload)"

# Is this the kind that stalls a run, or the kind that is merely chatty? Only the first is worth
# saying anything about; a warning on every notification is a warning nobody reads.
if printf '%s' "$summary" | grep -Eqi 'permission|approve|allow|confirm|waiting for your|needs your|idle'; then
  {
    echo "notification-record: this session is waiting for a person."
    echo "  ${summary}"
    echo
    echo "If nobody is watching this run, it is now stalled rather than working, and from outside"
    echo "that looks the same as a hard problem being thought about."
    echo
    echo "A permission prompt in an unattended run is a configuration defect, not a question: the"
    echo "grant belonged in settings.json at install time, where somebody decided it once and a"
    echo "reviewer could see the decision. Record which permission was asked for, finish what can"
    echo "be finished without it, and report the gap — do not wait."
  } >&2
  audit_record notification-record Notification ADVISED "waiting for input: ${summary}"
  exit 0
fi

audit_record notification-record Notification ALLOWED "${summary}"
exit 0
