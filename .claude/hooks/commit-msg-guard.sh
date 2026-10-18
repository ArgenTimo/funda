#!/usr/bin/env bash
#
# commit-msg-guard.sh — PreToolUse on `git commit`.
#
# A commit message is the only place the reason for a change survives. The diff shows what changed
# and never why; a year later the message is the whole record, and by then the person who could
# reconstruct it has gone.
#
# Which is exactly why `spec-archaeologist` reads commit messages before documentation: most of a
# project's reasoning lives there. A repository of "fix", "update" and "wip" has thrown that away
# permanently, and no amount of later diligence gets it back.
#
# WHAT IT REFUSES, and it is a short list, because a guard that argues about wording is a guard that
# gets removed:
#
#   - an empty message, or one made only of a template's own comment lines;
#   - a subject that is only a filler word: fix, update, changes, wip, stuff, misc, tmp, asdf;
#   - `--no-verify`, which skips the project's own commit hooks. That one blocks unconditionally:
#     the hooks it skips are the project's decision, not ours to route around.
#
# Everything else is ADVISORY. Style, capitalisation, imperative mood and line length are a project's
# convention, and imposing ours on a repository we did not write is how a harness earns its way out.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/cmdtext.sh
. "${HERE}/lib/cmdtext.sh"

input="$(cat 2>/dev/null || true)"
cmd=""
command -v jq >/dev/null 2>&1 && cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
[ -z "$cmd" ] && cmd="$(printf '%s' "$input" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -n1)"

printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit([[:space:]]|$)' \
  || { audit_record commit-msg-guard PreToolUse SKIPPED "not a git commit"; exit 0; }

# --- the one unconditional refusal ------------------------------------------------------------
# Matched outside any heredoc body: a commit message explaining that a bad guard teaches
# people to skip hooks is not an attempt to skip them, and this refused one that said so.
if cmd_flag_matches "$cmd" '--no-verify|(^|[[:space:]])-n([[:space:]]|$)'; then
  {
    echo "commit-msg-guard: BLOCKED — --no-verify skips this project's own commit hooks."
    echo "Those hooks are the project's decision about what must hold before a commit exists."
    echo "If one is wrong, fix or disable it where it is configured, in a change somebody reviews."
    echo "Skipping it silently makes every later commit's guarantees unknowable."
  } >&2
  audit_record commit-msg-guard PreToolUse BLOCKED "--no-verify"
  exit 2
fi

# --- the message ------------------------------------------------------------------------------
# `-F` and `-F -` supply the message from a file or stdin, which is the right way to write a long
# one and is not inspectable from here. Amend and squash reuse an existing message. Both pass.
if printf '%s' "$cmd" | grep -Eq -- '-F[[:space:]]|--file[[:space:]]|--amend|--squash|--fixup|-C[[:space:]]|--reuse-message'; then
  audit_record commit-msg-guard PreToolUse ALLOWED "message from a file or reused"
  exit 0
fi

# Two shapes. The heredoc one — `-m "$(cat <<'EOF'` with the message on the following lines — is how
# Claude Code writes almost every commit, and the plain-quote extraction below read its subject as
# `$(cat <<'EOF'`: two words, so every well-written commit drew a "thin subject" advisory.
subject=""
if printf '%s' "$cmd" | grep -Eq -- "-m[[:space:]]+\"?\\\$\(cat[[:space:]]+<<"; then
  subject="$(printf '%s\n' "$cmd" | awk '
    found && NF { sub(/^[[:space:]]+/, ""); print; exit }
    /<</ { found = 1 }')"
fi
[ -z "$subject" ] && subject="$(printf '%s' "$cmd" \
  | sed -nE 's/.*-m[[:space:]]+"([^"]*)".*/\1/p; s/.*-m[[:space:]]+'"'"'([^'"'"']*)'"'"'.*/\1/p' \
  | head -n1)"

if [ -z "$subject" ]; then
  # No -m and no -F means an editor opens, where the project's own template and hooks apply. That
  # is a better path than this one, not a worse one.
  audit_record commit-msg-guard PreToolUse SKIPPED "message written in the editor"
  exit 0
fi

first_word="$(printf '%s' "$subject" | tr '[:upper:]' '[:lower:]' | awk '{print $1}' | tr -d ':.,')"
words="$(printf '%s' "$subject" | wc -w | tr -d ' ')"

case "$first_word" in
  fix|update|updates|change|changes|wip|stuff|misc|tmp|temp|asdf|test|minor|cleanup|refactor)
    if [ "${words:-0}" -le 2 ]; then
      {
        echo "commit-msg-guard: BLOCKED — \"${subject}\" says nothing the diff does not."
        echo "The diff already shows what changed. The message is the only place the reason"
        echo "survives, and in a year it is the whole record."
        echo "Name what the change achieves, and where it is not obvious, why this way:"
        echo "    export: write the BOM so Excel reads the file as UTF-8"
      } >&2
      audit_record commit-msg-guard PreToolUse BLOCKED "filler subject: ${subject}"
      exit 2
    fi
    ;;
esac

# --- conventions the project declared ---------------------------------------------------------
# Imposing a style is not this guard's business; enforcing one the project wrote down is. Both read
# the profile, and both stay silent when it says nothing.
profile="${CLAUDE_PROJECT_DIR:-$PWD}/.ai-worker/project-profile.yml"
if [ -f "$profile" ]; then
  if grep -Eq '^[[:space:]]*commit_convention:[[:space:]]*"?conventional-commits' "$profile" \
     && ! printf '%s' "$subject" | grep -Eq '^(feat|fix|chore|docs|test|refactor|perf|build|ci|style|revert)(\([a-z0-9._/-]+\))?!?: [^ ]'; then
    {
      echo "commit-msg-guard: BLOCKED — \"${subject}\" is not a conventional commit subject."
      echo "This project declared conventional-commits (user_overrides.delivery.commit_convention)."
      echo "    feat(live): show the next three songs under now playing"
      echo "Types: feat fix chore docs test refactor perf build ci style revert."
    } >&2
    audit_record commit-msg-guard PreToolUse BLOCKED "not conventional: ${subject}"
    exit 2
  fi
  # A declared language policy covers the commit message: it is the first thing a reader of the
  # history sees. Letters from a non-Latin script in the subject are the leak this catches; accented
  # Latin (a venue called "Peña") is not. perl rather than `grep -P`: BSD grep on macOS has no -P,
  # and a check that errors out quietly is a check that never fires there.
  if awk '/language_policy:/{f=1} f&&/enabled:/{print; exit}' "$profile" | grep -q 'true' \
     && printf '%s' "$subject" | perl -CSD -ne 'BEGIN{$r=1} $r=0 if /[\x{0370}-\x{1FFF}\x{2E80}-\x{9FFF}\x{AC00}-\x{D7AF}\x{FB1D}-\x{FDFF}\x{FE70}-\x{FEFF}]/; END{exit $r}' 2>/dev/null; then
    {
      echo "commit-msg-guard: BLOCKED — the subject is not in the project's declared language."
      echo "  \"${subject}\""
      echo "user_overrides.language_policy applies to commit messages. Write it in English; the owner"
      echo "gets a translation in the chat report, not in the history."
    } >&2
    audit_record commit-msg-guard PreToolUse BLOCKED "subject outside the declared language"
    exit 2
  fi
fi

notes=""
[ "${words:-0}" -lt 4 ] && notes="${notes}  - a subject of ${words} word(s) rarely carries a reason\n"
printf '%s' "$subject" | grep -Eq '^[A-Za-z0-9_.-]+\.(py|ts|js|go|rb|java|md)([[:space:]]|:|$)' \
  && notes="${notes}  - the subject starts with a filename, which the diff already names\n"

if [ -n "$notes" ]; then
  { echo "commit-msg-guard (advisory): \"${subject}\""; printf "$notes"; } >&2
  audit_record commit-msg-guard PreToolUse ADVISED "thin subject"
  exit 0
fi

audit_record commit-msg-guard PreToolUse ALLOWED "subject carries a reason"
exit 0
