#!/usr/bin/env bash
#
# prod-guard.sh — PreToolUse on Bash. Commands that act on a live environment instead of this machine.
#
# Every other guard here protects the repository: what is written, committed, pushed. This one
# protects the running product, which the repository does not contain. A session that can reach a
# hosted database or a cloud project can change what real users see without a single line of diff,
# and nothing downstream — review, CI, the owner reading a pull request — ever sees it happen.
#
# The rule: **production changes only through the deploy pipeline**, which runs from the default
# branch after a human merged it. A session works against the local stack (`supabase start`, a
# database on localhost) and never against a hosted one.
#
# BLOCKED:
#   supabase  db push · db reset --linked · link · projects … · secrets … · functions deploy
#             · any command carrying --linked or --db-url to a non-local host
#   drizzle-kit push            bypasses migrations entirely, on whatever database it is pointed at
#   gcloud    run deploy · run services delete/update/update-traffic · projects … · iam …
#             · secrets versions access (reads a production credential into the transcript)
#   a database URL to a host that is not this machine, anywhere in the command
#   docker push
#
# What it cannot see, said plainly: a script that reads a production URL from a file and connects.
# `pnpm db:migrate` with a production DATABASE_URL in .env.local looks exactly like a local migrate.
# That is why .env files are unreadable and unwritable to the session, and why the deploy workflow,
# not a developer machine, holds the production credentials. This hook covers what is visible in the
# command line; the credential layout covers the rest.
#
# It BLOCKS. An advisory would be read after the production database had already changed.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }
# shellcheck source=lib/cmdtext.sh
. "${HERE}/lib/cmdtext.sh" 2>/dev/null || cmd_code() { printf '%s' "$1"; }

input="$(cat 2>/dev/null || true)"
cmd=""
command -v jq >/dev/null 2>&1 && cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
[ -z "$cmd" ] && cmd="$(printf '%s' "$input" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -n1)"
[ -z "$cmd" ] && { audit_record prod-guard PreToolUse SKIPPED "no command in the payload"; exit 0; }

# Heredoc bodies are data (a commit message explaining this guard is not a deploy), see cmdtext.sh.
code="$(cmd_code "$cmd" 2>/dev/null || printf '%s' "$cmd")"

block() {
  audit_record prod-guard PreToolUse BLOCKED "$1"
  {
    echo "prod-guard: BLOCKED — $1"
    echo
    echo "  Production changes only through the deploy workflow, after the owner merges to the"
    echo "  default branch. Work against the local stack (supabase start, localhost database)."
    echo "  If this really must happen, write the exact command into your report for the owner to"
    echo "  run himself — that keeps a human's decision in front of every change to the live product."
  } >&2
  exit 2
}

# The tool's name as a word anywhere outside a heredoc body — after a separator, after `pnpm exec`,
# after `env FOO=bar`, inside `bash -c "..."`. Matching a mention inside a quoted string too is
# deliberate: it fails closed, and the heredoc case (a commit message) is already stripped.
s='(^|[^[:alnum:]_./-])'

printf '%s' "$code" | grep -Eq "${s}supabase[[:space:]]+(db[[:space:]]+push|link|projects|secrets|functions[[:space:]]+deploy|orgs|branches)" \
  && block "a Supabase command that changes a hosted project."
printf '%s' "$code" | grep -Eq "${s}supabase[[:space:]][^;&|]*(--linked|--project-ref)" \
  && block "a Supabase command aimed at the linked (hosted) project."
printf '%s' "$code" | grep -Eq "drizzle-kit[[:space:]]+push" \
  && block "drizzle-kit push writes the schema directly and skips migrations, wherever it points."
printf '%s' "$code" | grep -Eq "${s}gcloud[[:space:]]+(run[[:space:]]+(deploy|services[[:space:]]+(delete|update|update-traffic|replace))|projects|iam|secrets[[:space:]]+versions[[:space:]]+access|sql)" \
  && block "a gcloud command that changes or reads the live cloud project."
printf '%s' "$code" | grep -Eq "${s}docker[[:space:]]+push" \
  && block "docker push publishes an image; images are published by the deploy workflow."

# A database URL pointing anywhere but this machine. Local Supabase listens on 127.0.0.1:54322; a
# CI service container is reached as localhost too. Anything else is somebody's real database.
urls="$(printf '%s' "$code" | grep -Eo '(postgres(ql)?|mysql)://[^[:space:]"'"'"']+' || true)"
if [ -n "$urls" ]; then
  while IFS= read -r u; do
    [ -z "$u" ] && continue
    host="$(printf '%s' "$u" | sed -E 's#^[a-z]+://([^@/]*@)?\[?([^]:/?]+).*#\2#')"
    case "$host" in
      localhost|127.0.0.1|0.0.0.0|::1|host.docker.internal|db|postgres|supabase_db_*) ;;
      *) block "a database URL to a non-local host (${host})." ;;
    esac
  done <<< "$urls"
fi

audit_record prod-guard PreToolUse ALLOWED "no live-environment action"
exit 0
