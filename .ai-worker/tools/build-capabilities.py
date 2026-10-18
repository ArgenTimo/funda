#!/usr/bin/env python3
"""build-capabilities.py — derive per-skill readiness from the skills themselves.

    python3 -I .ai-worker/tools/build-capabilities.py [--profile P] [--out FILE] [--template]

Each skill declares what it needs in its own frontmatter:

    metadata:
      requires: "toolchain.<lang>.coverage"
      degrades_to: needs_toolchain

Every skill without `requires` is `ready`. A `requires` naming a profile path is resolved against the
profile: present and non-null means `ready`, otherwise the declared `degrades_to`. A `requires` that
is prose rather than a path ("a test command — ...") is resolved by the rule written beside it here,
or left in `degrades_to` with the reason printed — never guessed.

--template writes the unresolved matrix (no profile) for capabilities.template.yml.
Only skills under .claude/skills/ are listed: a parked skill is not installed, and saying so is the
point of parking it.

Exit: 0 written · 3 could not run.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

try:
    import yaml
except ImportError:
    print("build-capabilities: DEGRADED — PyYAML is not installed (python3 -m pip install --user pyyaml)", file=sys.stderr)
    sys.exit(3)

ROOT = Path(__file__).resolve().parents[2]


def frontmatter(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    if not text.startswith("---"):
        return {}
    try:
        return yaml.safe_load(text.split("---", 2)[1]) or {}
    except yaml.YAMLError:
        return {}


def lookup(profile: dict, dotted: str):
    node = profile
    for key in dotted.split("."):
        if key == "<lang>":
            langs = (profile.get("detected") or {}).get("languages") or []
            values = [lookup(profile, dotted.replace("<lang>", lang, 1)) for lang in langs]
            return next((v for v in values if v not in (None, "", [], {})), None)
        if not isinstance(node, dict):
            return None
        node = node.get(key)
    return node


def resolve(requires: str, profile: dict | None) -> tuple[bool, str]:
    if profile is None:
        return False, "unresolved template"
    if requires.startswith("a test command"):
        ok = bool(lookup(profile, "detected.ci.test_cmd") or lookup(profile, "toolchain.<lang>.test"))
        return ok, "detected.ci.test_cmd or toolchain.<lang>.test"
    if requires.startswith("a running system"):
        return bool(lookup(profile, "detected.ci.platform") not in (None, "none")), "detected.ci.platform"
    match = re.match(r"^([a-z_<>.]+)", requires)
    if not match:
        return False, f"unrecognised requirement: {requires}"
    path = match.group(1).rstrip(".")
    value = lookup(profile, path)
    if "token" in requires:
        return False, f"{path} and a credential nobody can see from here"
    return value not in (None, "", [], {}, False), path


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--profile", default=str(ROOT / ".ai-worker/project-profile.yml"))
    ap.add_argument("--out", default=None)
    ap.add_argument("--template", action="store_true")
    a = ap.parse_args()

    profile = None
    if not a.template:
        try:
            profile = yaml.safe_load(Path(a.profile).read_text(encoding="utf-8")) or {}
        except (OSError, yaml.YAMLError) as exc:
            print(f"build-capabilities: cannot read the profile: {exc}", file=sys.stderr)
            return 3

    rows = []
    for skill in sorted((ROOT / ".claude/skills").glob("*/SKILL.md")):
        meta = (frontmatter(skill).get("metadata") or {})
        name = skill.parent.name
        requires = meta.get("requires")
        if not requires:
            rows.append((name, "ready", None))
            continue
        ok, why = resolve(str(requires), profile)
        rows.append((name, "ready" if ok else meta.get("degrades_to", "needs_toolchain"), f"{requires}" if not ok else None))

    width = max(len(n) for n, _, _ in rows) + 2
    out = [
        "# capabilities.yml — DERIVED by .ai-worker/tools/build-capabilities.py; do not edit.",
        "# Each skill's own frontmatter declares what it needs; this file is that, resolved"
        + (" against nothing (template)." if a.template else " against the project profile."),
        "",
        "skills:",
    ]
    for name, status, requires in rows:
        entry = f"{{status: {status}" + (f', requires: "{requires}"' if requires else "") + "}"
        out.append(f"  {(name + ':').ljust(width)} {entry}")
    target = Path(a.out) if a.out else ROOT / (".ai-worker/capabilities.template.yml" if a.template else ".ai-worker/capabilities.yml")
    target.write_text("\n".join(out) + "\n", encoding="utf-8")
    not_ready = [r for r in rows if r[1] != "ready"]
    print(f"build-capabilities: {len(rows)} skills, {len(not_ready)} not ready -> {target.relative_to(ROOT)}")
    for name, status, requires in not_ready:
        print(f"  {name}: {status} ({requires})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
