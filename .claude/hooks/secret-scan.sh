#!/usr/bin/env bash
#
# secret-scan.sh — PreToolUse hook for `git commit`.
#
# Scans the STAGED diff for credential material. Backend order: `gitleaks protect --staged` when
# installed, otherwise the patterns in .claude/security-patterns.yaml.
#
# Matches are REDACTED before printing. A hook that echoes a live token into a transcript has
# moved the credential somewhere new rather than protecting it.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
cmd=""
command -v jq >/dev/null 2>&1 && cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
[ -z "$cmd" ] && cmd="$(printf '%s' "$input" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -n1)"
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+commit' || exit 0

cwd=""; command -v jq >/dev/null 2>&1 && cwd="$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null || true)"
root="$(cd "${cwd:-$PWD}" 2>/dev/null && git rev-parse --show-toplevel 2>/dev/null || true)"
[ -z "$root" ] && root="${CLAUDE_PROJECT_DIR:-$PWD}"
cd "$root" || exit 0

git diff --cached --quiet 2>/dev/null && exit 0

# What a merge commit adds is the resolution, not the branch being merged in. `git diff --cached`
# compares the index against the FIRST parent only, so during a merge every line the other branch
# contributes reads as added — including lines committed long ago and already scanned by this hook
# when they were. Re-scanning them blocks every merge whose incoming history ever held a
# token-shaped fixture, and a guard that fires on work nobody changed is one people learn to pass
# with --no-verify. The lines genuinely new in a merge commit are those present in neither parent,
# so those are the ones scanned: a narrower scan, not a weaker one.
merge_head="$(git rev-parse -q --verify MERGE_HEAD 2>/dev/null || true)"

added_lines() {  # lines the index adds relative to the given commit (default: HEAD)
  git diff --cached -U0 "$@" -- | grep '^+' | grep -v '^+++' || true
}

# `gitleaks protect --staged` cannot be told about a second parent, and its .gitleaksignore
# fingerprints bind to a commit SHA a merge commit does not have, so on a merge it fails the same
# way and its allowlist does not carry over either. The pattern backend can be pointed at the
# resolution, so a merge is scanned by patterns and says so, rather than by neither.
if [ -n "$merge_head" ] && command -v gitleaks >/dev/null 2>&1; then
  echo "secret-scan: merge commit — the resolution is scanned with the pattern backend, because" >&2
  echo "  gitleaks cannot be limited to the lines that are new to both parents." >&2
fi

if [ -z "$merge_head" ] && command -v gitleaks >/dev/null 2>&1; then
  if ! out="$(gitleaks protect --staged --redact --no-banner 2>&1)"; then
    {
      echo "secret-scan: BLOCKED — gitleaks found credential material in the staged diff."
      printf '%s\n' "$out" | tail -n 30
      echo
      echo "If this is a deliberate fixture, give it an obviously fake shape and record it under"
      echo "'Known false positives' in .claude/security-guidance.md."
      echo "If it was ever a real value: removing it is not enough. Rotate it."
    } >&2
    audit_record secret-scan PreToolUse BLOCKED "gitleaks found credential material"
    exit 2
  fi
  audit_record secret-scan PreToolUse ALLOWED "gitleaks clean"
  exit 0
fi

patterns_file="${root}/.claude/security-patterns.yaml"
[ -f "$patterns_file" ] || patterns_file="${CLAUDE_PROJECT_DIR:-$root}/.claude/security-patterns.yaml"
[ -f "$patterns_file" ] || exit 0

pats="$(awk '
  /^  (hardcoded_secrets|credential_leak_paths):/ {inblock=1; next}
  /^  [a-z_]+:/ {inblock=0}
  inblock && /^      - / {
    line=$0; sub(/^      - /, "", line); sub(/[[:space:]]+#.*$/, "", line)
    gsub(/^'"'"'|'"'"'$/, "", line)
    if (length(line) > 3) print line
  }' "$patterns_file")"
[ -z "$pats" ] && exit 0

if [ -n "$merge_head" ]; then
  staged="$(comm -12 <(added_lines HEAD | sort -u) <(added_lines "$merge_head" | sort -u))"
else
  staged="$(added_lines)"
fi
[ -z "$staged" ] && exit 0

# The pattern file is PCRE: it uses inline flags `(?i)` and negative lookahead `(?!...)`, neither of
# which POSIX ERE has. Under `grep -E` those are not an error — grep reads `(?i)` as a group and the
# flag silently does nothing, which turned the most general hardcoded-secret pattern in the file into
# one that matches nothing at all. Prefer PCRE; fall back to ERE only where this grep has no -P, and
# say out loud which patterns then could not be compiled. A scanner that drops rules in silence is
# worse than no scanner, because it is believed.
if echo x | grep -qP 'x' 2>/dev/null; then
  grep_mode="-Pno"
else
  grep_mode="-Enoi"
fi

hits=""
uncompilable=0
while IFS= read -r p; do
  [ -z "$p" ] && continue
  probe="$p"
  if [ "$grep_mode" = "-Enoi" ]; then
    probe="${p#(\?i)}"                       # the flag is applied through -i instead
  fi
  # shellcheck disable=SC2086
  printf '' | grep $grep_mode -- "$probe" >/dev/null 2>&1
  rc=$?
  if [ "$rc" -gt 1 ]; then                   # 1 = no match on empty input; >1 = did not compile
    uncompilable=$((uncompilable + 1))
    continue
  fi
  # shellcheck disable=SC2086
  m="$(printf '%s' "$staged" | grep $grep_mode -- "$probe" 2>/dev/null | head -n 3 || true)"
  if [ -n "$m" ]; then
    redacted="$(printf '%s' "$m" | sed -E 's/(:.{0,6}).*/\1…[redacted]/')"
    hits="${hits}  - ${p}
$(printf '%s' "$redacted" | sed 's/^/      /')
"
  fi
done <<< "$pats"

if [ "$uncompilable" -gt 0 ]; then
  echo "secret-scan (advisory): ${uncompilable} pattern(s) in the pattern file could not be" >&2
  echo "  compiled by this grep and were NOT applied. This scan is weaker than it looks." >&2
fi

if [ -n "$hits" ]; then
  {
    echo "secret-scan: BLOCKED — the staged diff matches credential patterns:"
    printf '%s' "$hits"
    echo
    echo "Matches are redacted on purpose. Unstage, remove the value, and rotate it if it was real."
  } >&2
  audit_record secret-scan PreToolUse BLOCKED "pattern match in staged diff"
  exit 2
fi
audit_record secret-scan PreToolUse ALLOWED "no pattern match in staged diff"
exit 0
