#!/usr/bin/env bash
#
# edit-sanity.sh — PostToolUse on Edit / Write / MultiEdit. Does the file still parse?
#
# The gate at turn end catches a broken file, and by then the rest of the turn has been spent
# reasoning on top of it: further edits to a file that no longer parses, tests run against an import
# that fails, a diff built on a syntax error. The cost is not the mistake, it is the distance
# between making it and hearing about it.
#
# So this runs immediately after the write, on that one file, and nothing else. It is not a linter
# and must not become one — style belongs at the gate, where it is configured, batched and cheap.
# The question here is narrower and answerable in milliseconds: **is this file still readable by the
# thing that has to read it?**
#
# It does not block. PostToolUse cannot un-write the file, so a refusal here would report a problem
# and leave it in place. It reports, and the audit log records that it did.
#
# A parser that is not installed is reported as absent rather than as a pass. That distinction is
# the one this whole harness turns on, and it is cheapest to get right in the smallest hook.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

input="$(cat 2>/dev/null || true)"
path=""
if command -v jq >/dev/null 2>&1; then
  path="$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // empty' 2>/dev/null || true)"
fi
[ -z "$path" ] && { audit_record edit-sanity PostToolUse SKIPPED "no file path in the payload"; exit 0; }
[ -f "$path" ] && [ -s "$path" ] || { audit_record edit-sanity PostToolUse SKIPPED "not a readable file"; exit 0; }

name="$(basename "$path")"
checker=""; tool=""
case "$name" in
  *.py)                 tool="python3"; checker='python3 -c "import ast,sys; ast.parse(open(sys.argv[1], encoding=\"utf-8\").read())"' ;;
  *.json)               tool="python3"; checker='python3 -c "import json,sys; json.load(open(sys.argv[1], encoding=\"utf-8\"))"' ;;
  *.sh|*.bash)          tool="bash";    checker='bash -n' ;;
  *.yaml|*.yml)         tool="python3"; checker='python3 -c "import sys,yaml; yaml.safe_load(open(sys.argv[1], encoding=\"utf-8\"))"' ;;
  *.toml)               tool="python3"; checker='python3 -c "import sys,tomllib; tomllib.load(open(sys.argv[1], \"rb\"))"' ;;
  *) audit_record edit-sanity PostToolUse SKIPPED "no parser for ${name##*.}"; exit 0 ;;
esac

if ! command -v "$tool" >/dev/null 2>&1; then
  # Absent, not passing. A check that could not run has told you nothing, and reporting it as clean
  # is the failure mode every guard here is written against.
  audit_record edit-sanity PostToolUse DEGRADED "no ${tool}; ${name} not checked"
  exit 0
fi

if out="$(eval "$checker" "\"$path\"" 2>&1)"; then
  audit_record edit-sanity PostToolUse ALLOWED "${name} parses"
  exit 0
fi

{
  echo "edit-sanity: ${path} no longer parses after that edit."
  printf '%s\n' "$out" | tail -n 5
  echo
  echo "Fix it before building on it. Every edit after this one is reasoning about a file the"
  echo "toolchain cannot read, and the gate will not say so until the turn ends."
} >&2
audit_record edit-sanity PostToolUse ADVISED "${name} does not parse"
exit 0
