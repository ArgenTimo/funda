#!/usr/bin/env bash
#
# lockfile-guard.sh — PreToolUse on `git commit`. A manifest and its lockfile that disagree.
#
# A lockfile exists to make an install reproducible: the same lockfile resolves to the same bytes on
# every machine, forever. That guarantee holds only while the lockfile matches the manifest beside
# it, and a commit that changes one without the other silently ends it.
#
# Both directions are defects and they fail differently.
#
#   A MANIFEST WITHOUT ITS LOCKFILE is the common one. The dependency is declared and unresolved, so
#   the next install picks whatever satisfies the range today. It works on the machine that ran the
#   install, and CI gets a different version — a build that passed yesterday and fails now, for a
#   change nobody made.
#
#   A LOCKFILE WITHOUT ITS MANIFEST is the quieter one, and it usually means a hand edit or a bad
#   merge resolution. The lockfile now records a resolution that no manifest asks for, and the next
#   package-manager run overwrites it — taking with it whatever the edit was trying to achieve.
#
# It ADVISES rather than blocks. Both cases are legitimate sometimes: a lockfile refresh after an
# upstream advisory is a lockfile-only commit on purpose, and a manifest change that only edits a
# script or a field touches no dependency at all. A guard that blocked those would be wrong often
# enough to be removed, and the failure it prevents is a wrong version rather than a lost afternoon.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/gitfacts.sh
. "${HERE}/lib/gitfacts.sh" 2>/dev/null || true

input="$(cat 2>/dev/null || true)"
cmd=""; cwd=""
if command -v jq >/dev/null 2>&1; then
  cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
  cwd="$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null || true)"
fi
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit([[:space:]]|$)' \
  || { audit_record lockfile-guard PreToolUse SKIPPED "not a git commit"; exit 0; }

root=""
command -v git_root >/dev/null 2>&1 && root="$(git_root "${cwd:-$PWD}")"
[ -n "$root" ] || { audit_record lockfile-guard PreToolUse DEGRADED "no worktree resolved"; exit 0; }
cd "$root" || exit 0

staged="$(git diff --cached --name-only --diff-filter=ACMR 2>/dev/null || true)"
[ -z "$staged" ] && { audit_record lockfile-guard PreToolUse SKIPPED "nothing staged"; exit 0; }

#: manifest → the lockfiles any of its package managers may produce. Several per manifest, because
#: one repository can be worked with npm by one person and pnpm by another, and only one of the
#: lockfiles will exist.
pairs="package.json:package-lock.json,yarn.lock,pnpm-lock.yaml,bun.lockb
pyproject.toml:poetry.lock,uv.lock,pdm.lock
Pipfile:Pipfile.lock
Cargo.toml:Cargo.lock
go.mod:go.sum
composer.json:composer.lock
Gemfile:Gemfile.lock
mix.exs:mix.lock"

notes=""
while IFS= read -r file; do
  [ -z "$file" ] && continue
  dir="$(dirname "$file")"; name="$(basename "$file")"

  while IFS=: read -r manifest locks; do
    [ -z "$manifest" ] && continue

    # manifest staged, no lockfile beside it staged
    if [ "$name" = "$manifest" ]; then
      found=""
      for lock in ${locks//,/ }; do
        printf '%s\n' "$staged" | grep -qx "${dir#./}/${lock}" && found="$lock"
        [ "$dir" = "." ] && printf '%s\n' "$staged" | grep -qx "$lock" && found="$lock"
      done
      if [ -z "$found" ]; then
        # Only when one actually exists in the repository. A project that keeps no lockfile has made
        # that choice, and telling it about a file it deliberately does not have is noise.
        existing=""
        for lock in ${locks//,/ }; do
          [ -f "${dir}/${lock}" ] && existing="$lock"
        done
        [ -n "$existing" ] && notes="${notes}  - ${file} changed, ${existing} did not"$'\n'
      fi
    fi

    # lockfile staged, manifest beside it not staged
    for lock in ${locks//,/ }; do
      if [ "$name" = "$lock" ]; then
        target="${dir#./}/${manifest}"
        [ "$dir" = "." ] && target="$manifest"
        printf '%s\n' "$staged" | grep -qx "$target" \
          || notes="${notes}  - ${file} changed, ${manifest} did not"$'\n'
      fi
    done
  done <<< "$pairs"
done <<< "$staged"

if [ -z "$notes" ]; then
  audit_record lockfile-guard PreToolUse ALLOWED "manifests and lockfiles agree"
  exit 0
fi

{
  echo "lockfile-guard (advisory): a manifest and its lockfile are out of step."
  printf '%s' "$notes"
  echo
  echo "  A lockfile makes an install reproducible only while it matches the manifest beside it."
  echo "  A manifest without its lockfile leaves the dependency unresolved, so the next install"
  echo "  picks whatever satisfies the range today — it works where it was run and CI gets a"
  echo "  different version, which is a build that passed yesterday failing for a change nobody"
  echo "  made. A lockfile without its manifest usually means a hand edit or a merge resolution,"
  echo "  and the next package-manager run overwrites it."
  echo
  echo "  Run the package manager rather than editing either file, and stage both."
  echo "  Both cases are sometimes right — a lockfile refresh after an advisory, a manifest change"
  echo "  that only touches a script. If this is one of those, say which in the pull request."
} >&2

audit_record lockfile-guard PreToolUse ADVISED "manifest and lockfile out of step"
exit 0
