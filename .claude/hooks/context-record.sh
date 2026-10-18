#!/usr/bin/env bash
#
# context-record.sh — PreCompact and SessionEnd. Two facts about a run that nothing else records.
#
# ## PreCompact
#
# Compaction is not a detail of context management, it is an event that changes what the executor
# knows. Everything before it survives as a summary the model wrote, and a summary is a claim about
# a transcript rather than the transcript — which is the same distinction `design/06-agent-runtime.md`
# draws when it insists the transcript be read out of the CLI's event stream rather than from a
# summary the model produces at the end.
#
# For an unattended run this matters concretely. "The executor compacted at 09:41, at this context
# size" is a fact a reviewer may need when the second half of a run contradicts the first, and
# without it the contradiction looks like the model changing its mind.
#
# ## SessionEnd
#
# The audit log is per-invocation and append-only, which is right for evidence and useless for
# reading. This writes the one summary a person actually wants: which guards ran, how many times,
# and what they decided. A guard that never appears is the interesting line — a hook registered,
# present, executable, and silent for the whole run is exactly the failure `session-start.sh` checks
# for statically and cannot check while a run is happening.
#
# Neither branch blocks. Both are records, and a record that can refuse is a guard wearing the wrong
# name.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
event=""; size=""; strategy=""
if command -v jq >/dev/null 2>&1; then
  event="$(printf '%s' "$input" | jq -r '.hook_event_name // empty' 2>/dev/null || true)"
  size="$(printf '%s' "$input" | jq -r '.contextSize // .context_size // empty' 2>/dev/null || true)"
  strategy="$(printf '%s' "$input" | jq -r '.compactionStrategy // .trigger // empty' 2>/dev/null || true)"
fi

if [ "$event" = "PreCompact" ]; then
  audit_record context-record PreCompact ADVISED \
    "compaction: size=${size:-unknown} strategy=${strategy:-unknown}"
  {
    echo "context-record: this session is compacting."
    echo "  Everything before this point survives as a summary you wrote, not as what happened."
    echo "  Before relying on an earlier conclusion, re-establish it from a file, a command or the"
    echo "  ticket rather than from the summary — a summary is a claim about a transcript."
  } >&2
  exit 0
fi

# --- SessionEnd: the one readable pass over the log -------------------------------------------
log="$(audit_log_path)"
[ -f "$log" ] || { audit_record context-record SessionEnd DEGRADED "no audit log to summarise"; exit 0; }

summary="$(awk -F'\t' 'NF>=4 {count[$2"\t"$4]++} END {for (k in count) print count[k] "\t" k}' "$log" \
           2>/dev/null | sort -rn || true)"
[ -z "$summary" ] && { audit_record context-record SessionEnd DEGRADED "audit log unreadable"; exit 0; }

blocked="$(awk -F'\t' '$4 == "BLOCKED"' "$log" 2>/dev/null | wc -l | tr -d ' ')"
degraded="$(awk -F'\t' '$4 == "DEGRADED"' "$log" 2>/dev/null | wc -l | tr -d ' ')"

{
  echo "context-record: what the guards did this session."
  printf '%s\n' "$summary" | while IFS=$'\t' read -r n hook decision; do
    [ -n "$hook" ] && printf '  %4s  %-18s %s\n' "$n" "$hook" "$decision"
  done
  echo
  # A silent guard is the line worth reading, and it is the one a summary of what *did* happen
  # cannot show. Naming the registered hooks that never appear turns an absence into an entry.
  registered="$(for f in "${HERE}"/*.sh; do [ -f "$f" ] && basename "$f" .sh; done 2>/dev/null || true)"
  silent=""
  for hook in $registered; do
    grep -q "	${hook}	" "$log" 2>/dev/null || silent="${silent} ${hook}"
  done
  [ -n "$silent" ] && {
    echo "  Never fired:${silent}"
    echo "  A registered guard that is silent for a whole run is not proof it had nothing to say."
  }
  [ "${degraded:-0}" != "0" ] && echo "  ${degraded} check(s) could not run. A check that did not happen is not a check that passed."
} >&2

audit_record context-record SessionEnd ALLOWED "blocked=${blocked:-0} degraded=${degraded:-0}"
exit 0
