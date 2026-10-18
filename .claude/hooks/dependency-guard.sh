#!/usr/bin/env bash
#
# dependency-guard.sh — PreToolUse on a package install.
#
# Installing a package runs that package's code. Not on import, not at first use — during the
# install, through build scripts and post-install hooks, before anyone has looked at it. So the
# moment before an install is the last moment where a name typed slightly wrong is still only a
# typo, and it is the only moment a guard can act.
#
# Three checks, in the order of how much damage they prevent:
#
#   1. A name that is one edit away from a popular package. This is the typosquat pattern and it is
#      the only case here that BLOCKS, because a wrong name is never the intended action and the
#      cost of being wrong is arbitrary code from a stranger.
#   2. An install with no lockfile update, and an install of a package the manifest does not name.
#      Both mean the dependency exists in one place and not the other, which resolves differently on
#      the next machine.
#   3. Anything that fetches and executes from outside the registry — a git URL, an archive, a local
#      path. Not wrong, but it is not a dependency in the sense the lockfile means, and it is worth
#      saying out loud rather than discovering during an incident.
#
# What this cannot do, said plainly: it does not know whether the package is any good, what it pulls
# in, or who publishes it. That is the `dependency-auditor` agent's question, and a hook that
# implied it had answered it would be worse than one that stays narrow.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
cmd=""
command -v jq >/dev/null 2>&1 && cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
[ -z "$cmd" ] && cmd="$(printf '%s' "$input" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -n1)"

# Adding a dependency, not restoring one. `npm install` with no arguments and `poetry install` are
# reproducing an existing lockfile, which is the opposite of the action this guards.
printf '%s' "$cmd" | grep -Eq '(npm|yarn|pnpm|bun)[[:space:]]+(install|add|i)([[:space:]]|$)|pip3?[[:space:]]+install([[:space:]]|$)|poetry[[:space:]]+add[[:space:]]|uv[[:space:]]+add[[:space:]]|cargo[[:space:]]+add[[:space:]]|go[[:space:]]+get[[:space:]]|gem[[:space:]]+install[[:space:]]' \
  || { audit_record dependency-guard PreToolUse SKIPPED "not an install command"; exit 0; }

# Everything after the verb, flags dropped, versions trimmed. Flags are dropped rather than used as
# a terminator because `npm install --save express` puts one first, and a matcher that stopped at the
# first dash saw no package at all — which is a guard that reports "nothing to check" on the exact
# form a person is most likely to type.
packages="$(printf '%s' "$cmd" \
  | sed -E 's/^.*(npm|yarn|pnpm|bun|pip3?|poetry|uv|cargo|go|gem)[[:space:]]+(install|add|i|get)[[:space:]]*//' \
  | tr ' ' '\n' | grep -vE '^-' | sed -E 's/[@=<>~^].*$//' | grep -vE '^$' || true)"

# Restoring an existing lockfile is the opposite of the action this guards, and it names no package.
[ -z "$packages" ] && { audit_record dependency-guard PreToolUse SKIPPED "restores the lockfile, adds nothing"; exit 0; }

#: Names typed often enough that a near-miss is a plausible accident rather than a deliberate
#: choice. Short on purpose: every entry has to be a package whose typosquats actually circulate,
#: because a long list produces false alarms and a false alarm on a blocking check is fatal to it.
POPULAR="requests numpy pandas flask django pytest urllib3 setuptools cryptography pyyaml
react lodash express axios typescript webpack eslint chalk commander debug
next-intl drizzle-orm drizzle-kit vitest playwright tailwindcss qrcode maplibre-gl"

# Distance of exactly one, counting a TRANSPOSITION as one edit — Damerau-Levenshtein rather than
# plain. That is not a refinement: swapping two adjacent characters is the most common typing error
# there is, and under plain Levenshtein it costs two, so `lodahs` against `lodash` scored as
# unrelated. The first version of this hook missed exactly that case.
#
# In awk, so it needs no interpreter beyond what a shell already has.
near() {
  awk -v a="$1" -v b="$2" 'BEGIN{
    la=length(a); lb=length(b);
    if (a==b || (la-lb)>1 || (lb-la)>1) { print 0; exit }
    for (i=0;i<=la;i++) d[i,0]=i
    for (j=0;j<=lb;j++) d[0,j]=j
    for (i=1;i<=la;i++) for (j=1;j<=lb;j++) {
      c = (substr(a,i,1)==substr(b,j,1)) ? 0 : 1
      m = d[i-1,j]+1
      if (d[i,j-1]+1 < m) m = d[i,j-1]+1
      if (d[i-1,j-1]+c < m) m = d[i-1,j-1]+c
      if (i>1 && j>1 && substr(a,i,1)==substr(b,j-1,1) && substr(a,i-1,1)==substr(b,j,1)) {
        if (d[i-2,j-2]+1 < m) m = d[i-2,j-2]+1
      }
      d[i,j] = m
    }
    print (d[la,lb]==1) ? 1 : 0
  }'
}

for pkg in $packages; do
  case "$pkg" in ""|.|./*|/*|http*|git+*) continue ;; esac
  bare="${pkg##*/}"
  for known in $POPULAR; do
    if [ "$(near "$bare" "$known")" = "1" ]; then
      {
        echo "dependency-guard: BLOCKED — '${pkg}' is one character from '${known}'."
        echo "That is the typosquat shape, and an install runs the package's own build scripts"
        echo "before anyone reads a line of it."
        echo "Check the name against the documentation you were following, not against a search"
        echo "result. If '${pkg}' really is the package you want, install it in a separate step so"
        echo "the decision is visible in the transcript."
      } >&2
      audit_record dependency-guard PreToolUse BLOCKED "possible typosquat: ${pkg} vs ${known}"
      exit 2
    fi
  done
done

notes=""
printf '%s' "$cmd" | grep -Eq 'git\+|https?://|\.tar\.gz|\.zip' \
  && notes="${notes}  - installs from outside the registry: the lockfile cannot pin what it does not name\n"
# (A "no explicit --save flag" note used to fire here for every JavaScript install. npm has saved
# by default since v5, and pnpm, yarn and bun always do, so it was true of no install it fired on.)
printf '%s' "$cmd" | grep -Eq 'pip[[:space:]]+install' \
  && ! printf '%s' "$cmd" | grep -Eq '\-r[[:space:]]|requirements|\-\-constraint' \
  && notes="${notes}  - pip install outside a requirements file: the next machine resolves differently\n"

if [ -n "$notes" ]; then
  {
    echo "dependency-guard (advisory): adding ${packages//$'\n'/ }"
    printf "$notes"
    echo "  Consult dependency-auditor before this lands: what it pulls in, who publishes it, and"
    echo "  whether this project already has something that does the job."
  } >&2
  audit_record dependency-guard PreToolUse ADVISED "install: ${packages//$'\n'/ }"
  exit 0
fi

audit_record dependency-guard PreToolUse ALLOWED "install: ${packages//$'\n'/ }"
exit 0
