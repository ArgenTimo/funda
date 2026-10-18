#!/usr/bin/env python3
"""manifest.py — what the installed harness consists of, by content.

    python3 -I .ai-worker/tools/manifest.py build    write .ai-worker/install-manifest.yml
    python3 -I .ai-worker/tools/manifest.py verify   compare the tree against it

The manifest answers "is this the harness we installed", never "is this harness correct" — a hook
that always exits 0 has a perfectly stable digest. session-start.sh runs the same comparison at the
start of every session; this is the command a human runs on purpose.

Governed: everything under .claude/ and .ai-worker/ except what a run produces (the audit log, the
derived capabilities and routing files, onboarding questions). The project profile IS governed: it
ships, and a change to it is a change to what the gates run, which is exactly what should show up.

Exit: 0 written / intact · 1 drift found · 3 could not run.
"""
from __future__ import annotations

import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / ".ai-worker/install-manifest.yml"
EXCLUDE = {
    ".ai-worker/install-manifest.yml",
    ".ai-worker/hook-audit.log",
    ".ai-worker/capabilities.yml",
    ".ai-worker/change-routing.yml",
    ".ai-worker/onboarding-questions.yml",
    ".claude/settings.local.json",
}


def governed() -> list[Path]:
    files = []
    for base in (".claude", ".ai-worker"):
        for p in sorted((ROOT / base).rglob("*")):
            rel = p.relative_to(ROOT).as_posix()
            if p.is_file() and rel not in EXCLUDE and "__pycache__" not in rel:
                files.append(p)
    return files


def digest(p: Path) -> str:
    return "sha256:" + hashlib.sha256(p.read_bytes()).hexdigest()


def revision() -> str:
    try:
        out = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True)
        return out.stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "uncommitted"


def build() -> int:
    files = governed()
    lines = [
        "# Written by .ai-worker/tools/manifest.py. Do not edit: a hand-edited manifest records an",
        "# install that never happened, and the next `manifest.py build` replaces it.",
        "#",
        "# It answers 'is this the harness we installed', never 'is this harness correct' — a",
        "# hook that always exits 0 has a perfectly stable digest.",
        "manifest_version: 1",
        "template_revision: funda-1",
        f"built_at_revision: {revision()}",
        f"file_count: {len(files)}",
        "files:",
    ]
    lines += [f"  {p.relative_to(ROOT).as_posix()}: {digest(p)}" for p in files]
    MANIFEST.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"manifest: {len(files)} files -> {MANIFEST.relative_to(ROOT)}")
    return 0


def verify() -> int:
    if not MANIFEST.is_file():
        print("manifest: no install manifest; integrity is unknown, which is not the same as intact")
        return 3
    declared = {}
    for line in MANIFEST.read_text(encoding="utf-8").splitlines():
        if line.startswith("  ") and ": sha256:" in line:
            name, value = line.strip().split(": ", 1)
            declared[name] = value
    present = {p.relative_to(ROOT).as_posix(): p for p in governed()}
    missing = sorted(set(declared) - set(present))
    extra = sorted(set(present) - set(declared))
    modified = sorted(n for n in declared if n in present and digest(present[n]) != declared[n])
    for label, names in (("missing (their guards have not been running)", missing),
                         ("modified after install", modified),
                         ("extra (not part of the install)", extra)):
        if names:
            print(f"manifest: {len(names)} {label}:")
            for n in names[:10]:
                print(f"  - {n}")
            if len(names) > 10:
                print(f"  ... and {len(names) - 10} more")
    if not (missing or modified or extra):
        print(f"manifest: intact ({len(declared)} files)")
        return 0
    return 1


if __name__ == "__main__":
    command = sys.argv[1] if len(sys.argv) > 1 else "verify"
    sys.exit(build() if command == "build" else verify())
