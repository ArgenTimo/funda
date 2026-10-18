#!/usr/bin/env bash
#
# session-start.sh — SessionStart hook. Is this harness actually intact, here, now?
#
# `bash .ai-worker/tools/check-harness.sh` proves the harness is well-formed IN THE REPOSITORY THAT SHIPS IT. This runs
# in the repository that RECEIVED it, on a machine we do not control, and asks a different question:
# did the thing we installed survive the trip, and is the profile it was given coherent?
#
# Three failures this exists for, each of which is silent today:
#
#   1. A registered hook that is missing, not executable, or whose interpreter is absent. The
#      platform declines to run it and the session looks exactly like one where the guard passed.
#      Claude Code has shipped releases where plugin-declared hooks did not fire at all.
#   2. A profile that contradicts itself — `local_gate: required` with no test command anywhere.
#      That surfaces today as a failing run halfway through a ticket, in the client's repository,
#      rather than as a refusal here where it is cheap.
#   3. A profile that is absent because `project-bootstrap` never ran. Every skill then reads null
#      for everything and degrades, which is correct behaviour reported by nobody.
#
# THIS HOOK DOES NOT BLOCK. A SessionStart that refuses to start leaves an operator with no session
# in which to fix the thing it refused over, and the first response to that is to disable the hook.
# It reports, loudly and once, and writes what it found to the audit log so the report survives the
# scrollback. Whether a degraded harness may run a ticket is the run engine's decision, not a
# shell script's — and the run engine can read this log.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/audit.sh
. "${HERE}/lib/audit.sh" 2>/dev/null || audit_record() { :; }

ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
CLAUDE_DIR="${ROOT}/.claude"
PROFILE="${ROOT}/.ai-worker/project-profile.yml"

problems=()
note() { problems+=("$1"); }

# --- 1. every registered hook is present, executable, and has an interpreter ------------------
settings="${CLAUDE_DIR}/settings.json"
if [ -f "$settings" ] && command -v python3 >/dev/null 2>&1; then
  while IFS= read -r cmd; do
    [ -z "$cmd" ] && continue
    path="${cmd/\$\{CLAUDE_PROJECT_DIR\}/$ROOT}"
    if   [ ! -f "$path" ]; then note "registered hook is missing: ${path#"$ROOT"/}"
    elif [ ! -x "$path" ]; then note "registered hook is not executable: ${path#"$ROOT"/}"
    else
      # A shebang naming an interpreter that is not installed is the quietest failure of the three.
      # `#!/usr/bin/env python3` names its interpreter in the SECOND word: checking the first would
      # check `env`, which is always present, and pass every broken shebang of that form.
      shebang="$(head -n1 "$path")"
      case "$shebang" in
        '#!'*)
          first="$(printf '%s' "$shebang" | sed 's|^#!||' | awk '{print $1}')"
          second="$(printf '%s' "$shebang" | sed 's|^#!||' | awk '{print $2}')"
          case "$(basename "$first")" in
            env) interp="$second" ;;
            *)   interp="$first"  ;;
          esac
          if [ -n "$interp" ]; then
            base="$(basename "$interp")"
            command -v "$base" >/dev/null 2>&1 || note "hook interpreter not found: $base (${path#"$ROOT"/})"
          fi
          ;;
      esac
    fi
  done < <(python3 - "$settings" <<'PY' 2>/dev/null || true
import json, sys
try:
    d = json.load(open(sys.argv[1]))
except Exception:
    sys.exit(0)
for entries in (d.get("hooks") or {}).values():
    for entry in entries:
        for hook in entry.get("hooks", []):
            command = hook.get("command")
            if command:
                print(command)
PY
  )
else
  note "settings.json is absent or python3 is missing; hooks were not verified"
fi

# --- 1b. the tools the guards themselves need ----------------------------------------------------
# Every PreToolUse guard reads its payload with jq. Without it the payload parses to nothing, the
# guard sees no path and no command, and it ALLOWS — scope-guard included. That is the quietest way
# this whole harness can be off, so it is reported first and by name.
for bin in jq git perl python3; do
  command -v "$bin" >/dev/null 2>&1 || note "required by the hooks and not installed: ${bin}$( [ "$bin" = jq ] && printf ' — without it most guards cannot read their input and allow everything')"
done
python3 -c 'import yaml' >/dev/null 2>&1 || note "python3 has no PyYAML: the profile and the install manifest were not checked (python3 -m pip install --user pyyaml)"

# --- 2. the profile exists and does not contradict itself --------------------------------------
if [ ! -f "$PROFILE" ]; then
  note "no project-profile.yml — project-bootstrap has not run, so every skill will read null"
elif command -v python3 >/dev/null 2>&1; then
  while IFS= read -r line; do [ -n "$line" ] && note "$line"; done < <(python3 - "$PROFILE" <<'PY' 2>/dev/null || true
import sys
try:
    import yaml
except ImportError:
    sys.exit(0)
try:
    p = yaml.safe_load(open(sys.argv[1])) or {}
except Exception as exc:
    print(f"project-profile.yml does not parse: {str(exc).splitlines()[0]}")
    sys.exit(0)

supplied = p.get("supplied") or {}
detected = p.get("detected") or {}
policy = supplied.get("policy") or {}
ci = detected.get("ci") or {}
toolchain = p.get("toolchain") or {}

# A gate that is required and unrunnable. This is the contradiction that costs a whole run.
has_test = bool(ci.get("test_cmd")) or any(
    (entry or {}).get("test") for entry in toolchain.values() if isinstance(entry, dict)
)
if policy.get("local_gate") == "required" and not has_test:
    print("profile says local_gate: required but names no test command "
          "(detected.ci.test_cmd and every toolchain.*.test are null)")

# A code host named without the one field every operation needs.
host = supplied.get("code_host") or {}
if host.get("kind") and not host.get("repository"):
    print(f"code_host.kind is {host['kind']} but repository is null")

# A CI platform named without the file that defines it.
if ci.get("platform") not in (None, "none") and not ci.get("pipeline_file"):
    print(f"detected.ci.platform is {ci['platform']} but pipeline_file is null")

# The tracker's status map is what turns a lifecycle stage into this client's column name.
tracker = supplied.get("tracker") or {}
if tracker.get("kind") and not (tracker.get("status_map") or {}):
    print(f"tracker.kind is {tracker['kind']} but status_map is empty")
PY
  )
fi

# --- 3. the files are the ones that were installed ---------------------------------------------
# Registered, present and executable is a property of a path. This is a property of the CONTENT, and
# it is the only one that distinguishes a hook somebody edited from the hook we shipped — a
# distinction the two checks above cannot make, because an edited hook is still present and still
# executable.
manifest="${ROOT}/.ai-worker/install-manifest.yml"
if [ ! -f "$manifest" ]; then
  note "no install manifest: this harness's integrity is unknown, which is not the same as intact"
elif command -v python3 >/dev/null 2>&1; then
  while IFS= read -r line; do [ -n "$line" ] && note "$line"; done < <(
    MANIFEST="$manifest" TREE="$ROOT" python3 <<'MANIFESTCHECK' 2>/dev/null || true
import hashlib
import os
import sys

try:
    import yaml
except ImportError:
    sys.exit(0)

tree, manifest = os.environ["TREE"], os.environ["MANIFEST"]
try:
    declared = (yaml.safe_load(open(manifest, encoding="utf-8")) or {}).get("files") or {}
except Exception:
    print("install manifest does not parse, so integrity is unknown")
    sys.exit(0)

modified, missing = [], []
for name, expected in declared.items():
    path = os.path.join(tree, name)
    if not os.path.isfile(path):
        missing.append(name)
        continue
    with open(path, "rb") as handle:
        if "sha256:" + hashlib.sha256(handle.read()).hexdigest() != expected:
            modified.append(name)


def first(names):
    shown = ", ".join(sorted(names)[:3])
    return shown + ("..." if len(names) > 3 else "")


# Reported separately because they mean opposite things. A modified file is a signal about the
# client's intent and must not be overwritten; a missing one means a guard has not been running,
# so every gate that passed since passed without it.
if missing:
    print(f"{len(missing)} installed file(s) are gone, so their guards have not run: {first(missing)}")
if modified:
    print(f"{len(modified)} installed file(s) changed after install: {first(modified)}")
MANIFESTCHECK
  )
fi

# --- where the work stands ------------------------------------------------------------------------
# Not a check: orientation for a session that starts cold. The progress log is the project's record
# of finished steps; its last rows are what the owner last saw.
status_line=""
log="${ROOT}/docs/progress-log.md"
if [ -f "$log" ]; then
  last="$(grep -E '^\|[[:space:]]*[0-9]{4}-' "$log" | tail -n 1 | tr -s ' ' | cut -c1-160)"
  [ -n "$last" ] && status_line="last progress entry: ${last}"
fi
branch="$(cd "$ROOT" 2>/dev/null && git rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
[ -n "$branch" ] && echo "session-start: on branch ${branch}${status_line:+; ${status_line}}"

# --- report, never refuse ----------------------------------------------------------------------
if [ ${#problems[@]} -eq 0 ]; then
  audit_record session-start SessionStart ALLOWED "harness intact, profile coherent"
  exit 0
fi

{
  echo "session-start: the harness is DEGRADED. Work can proceed; these are not blocking."
  for p in "${problems[@]}"; do echo "  - $p"; done
  echo
  echo "A guard that is registered but cannot run is indistinguishable from one that ran and"
  echo "approved. Re-run project-bootstrap, or fix the paths above, before trusting a green gate."
}
# stdout, not stderr: for SessionStart, stdout is what reaches the session's context. On stderr this
# report was visible in a terminal transcript and to nobody who could act on it.

audit_record session-start SessionStart DEGRADED "${#problems[@]} problem(s): ${problems[0]}"
exit 0
