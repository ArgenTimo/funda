#!/usr/bin/env bash
#
# skill-hint.sh — UserPromptSubmit. Which of the installed skills covers what was just asked?
#
# The harness review's second finding: no prompt names any skill, so almost every skill in this
# folder relies purely on auto-triggering — inside a headless session where nobody can see whether
# it fired. A skill that does not fire is indistinguishable from a skill that fired and had nothing
# to say, and both look exactly like a skill that was never installed.
#
# This does not force a skill to run and must not pretend to. It writes the candidates to stdout,
# which `UserPromptSubmit` puts into the model's context, and to the audit log, which is where the
# question "did the right skill fire for this ticket" becomes answerable after the fact rather than
# never.
#
# THE MATCH IS DELIBERATELY DUMB. It looks for the quoted trigger phrases a `description:` already
# carries, case-insensitively, as whole words. A cleverer matcher would be a second opinion about
# what the request is, competing with the model's own — and when the two disagreed, the hint would
# be noise. What this can honestly claim is: *the skill's own stated trigger appears in the request.*
#
# Silence is the common case and the correct one. A hint on every prompt is a hint nobody reads.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
prompt=""
command -v jq >/dev/null 2>&1 && prompt="$(printf '%s' "$input" | jq -r '.prompt // empty' 2>/dev/null || true)"

skills_dir="${CLAUDE_PROJECT_DIR:-$PWD}/.claude/skills"
if [ -z "$prompt" ] || [ ! -d "$skills_dir" ] || ! command -v python3 >/dev/null 2>&1; then
  audit_record skill-hint UserPromptSubmit DEGRADED "no prompt, no skills directory, or no python3"
  exit 0
fi

hits="$(SKILLS_DIR="$skills_dir" PROMPT="$prompt" python3 <<'PY' 2>/dev/null || true
import os
import re
from pathlib import Path

prompt = os.environ["PROMPT"].lower()
root = Path(os.environ["SKILLS_DIR"])

#: Phrases too common to mean anything. A trigger that fires on every prompt is worse than no
#: trigger: it teaches a reader that the hint carries no information, and then the one that matters
#: is skipped with the rest.
STOPWORDS = {"the", "a", "an", "test", "tests", "code", "file", "change", "add", "fix", "run"}

matches: list[tuple[str, str]] = []
for skill in sorted(root.glob("*/SKILL.md")):
    try:
        head = skill.read_text(encoding="utf-8")[:4000]
    except OSError:
        continue
    frontmatter = head.split("---", 2)[1] if head.startswith("---") else head
    # The phrases a description already quotes as its triggers. Reading the skill's own declaration
    # rather than keeping a second list is the whole point: a separate rules file would be one more
    # thing to drift, and this one cannot disagree with the skill it describes.
    # Whitespace collapsed before matching, and this is not tidiness.
    #
    # A `description: >-` block wraps at the column, so a quoted trigger can arrive as
    # 'make\n  the test pass' — with the newline and the indent inside the quotes. Compared against
    # a prompt, that matches nothing, and the hook then reports "no skill trigger matched the
    # request", which is indistinguishable from a request that genuinely matched nothing.
    #
    # It was silently true for 21 of 235 phrases from the moment the descriptions were folded, and
    # it was found by running the harness for real rather than by reading it.
    # Double quotes and typographic quotes only, never an apostrophe. A description saying
    # "somebody's repository" would otherwise yield the span between two apostrophes as a candidate
    # trigger — a phrase no skill declared, matched against every prompt containing it.
    for raw in re.findall(r"[\"“]([^\"”]{4,60})[\"”]", frontmatter):
        phrase = re.sub(r"\s+", " ", raw)
        candidate = phrase.strip().lower()
        if not candidate or candidate in STOPWORDS or len(candidate.split()) > 6:
            continue
        if re.search(r"(?<![a-z0-9])" + re.escape(candidate) + r"(?![a-z0-9])", prompt):
            matches.append((skill.parent.name, candidate))
            break

for name, phrase in matches[:5]:
    print(f"{name}\t{phrase}")
PY
)"

if [ -z "$hits" ]; then
  audit_record skill-hint UserPromptSubmit SKIPPED "no skill trigger matched the request"
  exit 0
fi

{
  echo "skill-hint: the request contains a phrase these skills declare as their own trigger."
  printf '%s\n' "$hits" | while IFS=$'\t' read -r name phrase; do
    [ -n "$name" ] && echo "  ${name} — matched \"${phrase}\""
  done
  echo "Read the ones that apply. This is a lexical match on their own descriptions, not a judgement"
  echo "about the work: a skill not listed here may still be the right one."
}

audit_record skill-hint UserPromptSubmit ADVISED \
  "matched: $(printf '%s' "$hits" | cut -f1 | tr '\n' ' ')"
exit 0
