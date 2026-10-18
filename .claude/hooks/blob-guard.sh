#!/usr/bin/env bash
#
# blob-guard.sh — PreToolUse on `git commit`. What is about to enter the history permanently.
#
# A large file committed to git is not stored in the working tree; it is stored in **every clone,
# forever**. Deleting it in a later commit does not remove it — the object stays reachable from the
# commit that added it, so the repository keeps paying for it in every fetch, every CI checkout and
# every new developer's first clone.
#
# Removing it for real means rewriting history, which invalidates every open review and every branch
# anybody has. That is why this is one of the few things worth stopping *before* it happens: the
# window between "committed" and "irreversible without a rewrite" is one push long.
#
# Three things, and the second is the one people are surprised by.
#
#   1. A LARGE FILE. Over the threshold, whatever it is.
#   2. A BINARY the repository does not otherwise carry. Binaries do not diff, do not merge, and are
#      re-stored in full on every change — so a small binary edited weekly costs more over a year
#      than a large one committed once.
#   3. Something that looks like a build output, an archive, a database or a media file.
#
# It BLOCKS. An advisory would be read after the commit exists, and by then the only remedies are a
# rewrite or living with it.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/gitfacts.sh
. "${HERE}/lib/gitfacts.sh" 2>/dev/null || true

#: Bytes. Chosen against what a repository notices rather than what a filesystem does: a megabyte is
#: already larger than almost any source file, and small enough that a legitimate exception —
#: a fixture, an icon set — is worth one sentence in the pull request.
MAX_BYTES=1048576
#: Icons, images and fonts a web app ships on purpose (favicon, PWA icons, fonts for printable cards).
WEB_ASSET_MAX_BYTES=262144

input="$(cat 2>/dev/null || true)"
cmd=""; cwd=""
if command -v jq >/dev/null 2>&1; then
  cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
  cwd="$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null || true)"
fi
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit([[:space:]]|$)' \
  || { audit_record blob-guard PreToolUse SKIPPED "not a git commit"; exit 0; }

root=""
command -v git_root >/dev/null 2>&1 && root="$(git_root "${cwd:-$PWD}")"
[ -n "$root" ] || { audit_record blob-guard PreToolUse DEGRADED "no worktree resolved"; exit 0; }
cd "$root" || exit 0

findings=""; worst=""
while IFS= read -r file; do
  [ -z "$file" ] && continue
  [ -f "$file" ] || continue

  size="$(wc -c < "$file" 2>/dev/null | tr -d ' ' || echo 0)"
  note=""

  if [ "${size:-0}" -gt "$MAX_BYTES" ]; then
    note="$(( size / 1024 ))KB, over $(( MAX_BYTES / 1024 ))KB"
  else
    # `git diff --numstat` prints a dash for both counts when a file has no line structure, which is
    # git's own answer to "is this binary" and therefore the right one to use — it matches what git
    # will actually do when storing and merging it.
    numstat="$(git diff --cached --numstat -- "$file" 2>/dev/null | head -n1 || true)"
    case "$numstat" in
      -$'\t'-*)
        # A web application ships small binary assets on purpose: a favicon, app icons, a font for
        # the printable cards. Those are allowed under WEB_ASSET_MAX_BYTES; anything else binary, or
        # any asset above that, is still the decision this guard exists to make visible.
        case "$(basename "$file")" in
          *.ico|*.png|*.jpg|*.jpeg|*.gif|*.webp|*.avif|*.woff|*.woff2|*.ttf|*.otf)
            [ "${size:-0}" -gt "$WEB_ASSET_MAX_BYTES" ] \
              && note="binary asset of $(( size / 1024 ))KB, over $(( WEB_ASSET_MAX_BYTES / 1024 ))KB for an icon, image or font" ;;
          *) note="binary: it does not diff, does not merge, and is re-stored in full on every change" ;;
        esac ;;
    esac
  fi

  # A shape that is almost never meant to be in a repository, whatever its size.
  case "$(basename "$file")" in
    *.zip|*.tar|*.tar.gz|*.tgz|*.rar|*.7z|*.jar|*.war|*.whl|*.egg)
      note="${note:+$note; }an archive" ;;
    *.db|*.sqlite|*.sqlite3|*.mdb|*.dump|*.sql.gz)
      note="${note:+$note; }a database file" ;;
    *.mp4|*.mov|*.avi|*.mkv|*.wav|*.psd|*.sketch|*.iso|*.dmg|*.exe|*.dll|*.so|*.dylib|*.o|*.a|*.pyc|*.class)
      note="${note:+$note; }a media or build artefact" ;;
  esac

  [ -n "$note" ] && { findings="${findings}  - ${file} — ${note}"$'\n'; worst="${worst:-$file}"; }
done < <(git diff --cached --name-only --diff-filter=ACM 2>/dev/null || true)

if [ -z "$findings" ]; then
  audit_record blob-guard PreToolUse ALLOWED "nothing oversized or binary in the staged diff"
  exit 0
fi

{
  echo "blob-guard: BLOCKED — the staged diff adds to the history permanently:"
  printf '%s' "$findings"
  echo
  echo "  A file committed here is stored in every clone, forever. Deleting it in a later commit"
  echo "  does not remove it: the object stays reachable from the commit that added it, so every"
  echo "  fetch, every CI checkout and every new clone keeps paying for it."
  echo "  Removing it for real means rewriting history, which invalidates every open review and"
  echo "  every branch anybody has."
  echo
  echo "  Unstage it, and then:"
  echo "    - a build output or an archive belongs in .gitignore, not in the tree;"
  echo "    - a large asset belongs in the project's large-file store, or wherever this project"
  echo "      already keeps them — look before deciding;"
  echo "    - a fixture this big is usually a fixture that could be smaller."
  echo
  echo "  If it genuinely belongs, say so in the pull request with the reason. This is a decision"
  echo "  somebody should see being made, not one that happens by staging a directory."
} >&2

audit_record blob-guard PreToolUse BLOCKED "oversized or binary: $(basename "$worst")"
exit 2
