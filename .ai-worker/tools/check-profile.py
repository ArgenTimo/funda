#!/usr/bin/env python3
"""check-profile.py — validate a project profile before anything reads it.

    python3 -I .ai-worker/tools/check-profile.py [PROFILE]     (default: .ai-worker/project-profile.yml)

Checks the per-field types the schema states that matter for running a gate, and every coherence
rule at the bottom of project-profile.schema.yml. Those rules are the half a per-field check cannot
express: combinations that are each valid and jointly impossible, which otherwise surface halfway
through a task as an error about a missing command.

A finding is never a reason to guess a value. Leave the field null and report it.

Exit: 0 coherent · 1 findings · 3 could not run (no PyYAML, file missing or unparseable).
"""
from __future__ import annotations

import sys
from pathlib import Path

try:
    import yaml
except ImportError:
    print("check-profile: DEGRADED — PyYAML is not installed (python3 -m pip install --user pyyaml)", file=sys.stderr)
    sys.exit(3)

ENUMS = {
    ("supplied", "policy", "local_gate"): {"required", "best_effort", "off"},
    ("supplied", "policy", "typecheck_gate"): {"advisory", "blocking"},
    ("supplied", "policy", "decomposition"): {"propose_only", "off"},
    ("supplied", "policy", "ci_bootstrap"): {"propose", "off"},
    ("supplied", "code_host", "kind"): {None, "github", "gitlab"},
    ("supplied", "tracker", "kind"): {None, "jira"},
    ("supplied", "owner", "role"): {None, "developer", "delegating_developer", "non_developer"},
    ("detected", "ci", "platform"): {None, "github-actions", "gitlab-ci", "none"},
}


def get(d: dict, *path, default=None):
    for key in path:
        if not isinstance(d, dict):
            return default
        d = d.get(key)
    return default if d is None else d


def main() -> int:
    path = Path(sys.argv[1] if len(sys.argv) > 1 else ".ai-worker/project-profile.yml")
    if not path.is_file():
        print(f"check-profile: no profile at {path}", file=sys.stderr)
        return 3
    try:
        p = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    except yaml.YAMLError as exc:
        print(f"check-profile: {path} does not parse: {str(exc).splitlines()[0]}", file=sys.stderr)
        return 3

    findings: list[str] = []
    note = findings.append

    if p.get("profile_version") != 1:
        note("profile_version must be 1; a profile from another version is refused, not read partially")

    for keys, allowed in ENUMS.items():
        value = get(p, *keys)
        if value is None and None in allowed:
            continue
        if value is not None and value not in allowed:
            note(f"{'.'.join(keys)} is {value!r}; allowed: {sorted(v for v in allowed if v)}")

    toolchain = p.get("toolchain") or {}
    languages = get(p, "detected", "languages", default=[]) or []
    ci = get(p, "detected", "ci", default={}) or {}

    # --- coherence (project-profile.schema.yml) --------------------------------------------------
    has_test = bool(ci.get("test_cmd")) or any(
        (entry or {}).get("test") for entry in toolchain.values() if isinstance(entry, dict)
    )
    if get(p, "supplied", "policy", "local_gate") == "required" and not has_test:
        note("gate-required-without-a-command: local_gate is required and no test command is named")
    if get(p, "supplied", "code_host", "kind") and not get(p, "supplied", "code_host", "repository"):
        note("code-host-without-a-repository: code_host.kind is set and repository is null "
             "(expected until the repository exists — set it in a bootstrap session)")
    if get(p, "supplied", "tracker", "kind") and not get(p, "supplied", "tracker", "status_map"):
        note("tracker-without-a-status-map: a tracker is named with an empty status_map")
    if not get(p, "supplied", "tracker", "kind") and not get(p, "supplied", "work_source", "plan"):
        note("tracker-absent-without-a-work-source: no tracker and no work_source.plan, so no task has written criteria")
    if ci.get("platform") not in (None, "none") and not ci.get("pipeline_file"):
        note("ci-platform-without-a-pipeline-file: a CI platform is named without its file")
    if get(p, "user_overrides", "language_policy", "enabled") and not get(p, "user_overrides", "language_policy", "policy_language"):
        note("language-policy-without-a-language: the policy is on and names no language")
    primary = get(p, "detected", "primary_language")
    if primary and primary not in languages:
        note(f"primary-language-not-among-languages: {primary} is not in detected.languages")
    for lang in toolchain:
        if lang not in languages:
            note(f"toolchain-for-an-undetected-language: toolchain.{lang} exists and {lang} is not in detected.languages")

    # --- files the profile points at -------------------------------------------------------------
    root = path.resolve().parent.parent
    for keys in (("supplied", "work_source", "plan"), ("detected", "ci", "pipeline_file")):
        target = get(p, *keys)
        if target and not (root / target).exists():
            note(f"{'.'.join(keys)} names {target}, which does not exist")
    for source in get(p, "detected", "rule_sources", default=[]) or []:
        if not (root / source).exists():
            note(f"detected.rule_sources names {source}, which does not exist (the arbiter would cite a missing document)")

    if findings:
        print(f"check-profile: {len(findings)} finding(s) in {path}")
        for f in findings:
            print(f"  - {f}")
        return 1
    print(f"check-profile: {path} is coherent")
    return 0


if __name__ == "__main__":
    sys.exit(main())
