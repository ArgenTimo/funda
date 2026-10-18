---
name: shell-script-discipline
description: >-
  Writing a shell script that behaves the same on a machine you have never seen — failure that
  actually stops, quoting that survives a space, and tools that differ between GNU, BSD and
  busybox. ACTIVATE when writing or changing any shell script, hook or CI step. Triggers on
  "add a script", "the CI step", "bash", "it works on my machine". MUST NOT let a pipeline's
  failure be swallowed by a filter that succeeded at filtering nothing — and MUST NOT assume the
  local `grep`, `sed` or `date` is the one that will run.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The first three lines

```sh
set -euo pipefail
```

**`-e`** stops on a failing command, **`-u`** on an unset variable — the one that turns a typo into
`rm -rf /` when a path variable is empty — and **`-o pipefail`** makes a pipeline fail when any stage
does, not only the last.

Without `pipefail`, `cmd | head` succeeds whenever `head` succeeds, which is always. A verification
written as a pipeline has been reporting success for the filter rather than the check.

Know what `-e` does **not** cover: a command in an `if`, one followed by `||`, one inside `$( )` used
in a condition, and a failure in a function called in a test context. Where a status matters, check
it explicitly rather than trusting the flag.

## Quote everything

`"$var"`, always, including `"$@"` and every path. An unquoted variable is split on whitespace and
glob-expanded, so a directory with a space becomes two arguments and a filename containing `*`
becomes a wildcard.

This is not stylistic. It is the difference between a script that works and one that works until
somebody clones the repository into a path with a space in it — which on macOS is the default.

## Tools differ, and the differences are silent

**This is the one that costs most**, because the script works where it was written:

- **`grep`** — GNU, BSD, busybox and ugrep disagree about escaping in basic regular expressions. A
  pattern using `\+` is a syntax error under some of them, and a `grep` that errors returns nothing,
  which looks exactly like a clean result. Prefer `grep -E`, or `awk` where the pattern is doing real
  work.
- **`sed -i`** takes an argument on BSD and not on GNU. The portable form is a temporary file.
- **`date`** parses relative dates on GNU and not on BSD.
- **`readlink -f`**, `mktemp`, `stat`, `sort -h` — all differ.

The rule that avoids the whole class: **when a detector finds nothing, that must be distinguishable
from the detector not running.** A pattern that fails to compile and a diff that is clean produce the
same empty output.

## Fail loudly, and say where

A script that exits non-zero with no message forces the reader to bisect it. Report which step
failed and what was expected. And where a script cannot do its job — a missing tool, an absent
directory — that is an **error**, not a silent skip: a check that could not run is not a check that
passed.

## Two more that bite in CI

**A `cd` that fails** leaves the script running in the wrong directory. `cd "$dir" || exit 1`, every
time.

**A temporary file that is not cleaned up** on the failure path. A `trap` on `EXIT` runs on both
paths, which is the only version that holds.
