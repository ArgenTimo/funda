---
name: finding-waiver-expiry
description: >-
  An accepted scanner or dependency finding is bound to the file it was accepted in and expires:
  editing the file voids the waiver, and a date brings it back for review. ACTIVATE when
  suppressing a finding, and when a scan reports fewer than last time. Triggers on "nosec",
  "noqa", "suppress this finding", "known issue". MUST NOT accept a suppression with no reason,
  owner and expiry — an unbounded waiver is a finding deleted rather than accepted.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## What a bare suppression comment actually does

`# nosec`, `# noqa`, `// eslint-disable-next-line` next to a line silences the scanner **forever**,
for **whatever that line becomes**. The code moves, the function is rewritten, the query is changed
from a constant to an interpolated string — and the comment travels with it, still silencing.

So the suppression outlives the reasoning that justified it, and there is no moment at which anyone
is asked to look again. That is not accepting a risk; it is removing the ability to see it.

## What a waiver carries

```yaml
- rule: "B608 hardcoded_sql_expressions"
  path: "src/reports/export.py"
  file_digest: "sha256:1f0c…"     # what was true when this was accepted
  reason: "the interpolated value is a column name from a closed list, validated at line 31"
  accepted_by: "a person, or the ticket that decided it"
  expires: "2026-06-30"
```

Each field removes one way a suppression rots:

- **`file_digest`** — the waiver applies to the file **as it was**. Edit the file and the waiver no
  longer matches, so the finding returns and is re-triaged against the code that exists now. This is
  the field that matters most, because "the reason stopped being true" is exactly what an edit is.
- **`reason`** — states the argument, not the conclusion. "False positive" is not a reason; "the
  value comes from a closed list validated at line 31" is one, and it can be checked and it can
  become false.
- **`accepted_by`** — a waiver is a decision, and decisions have owners. An anonymous one is a
  decision nobody made.
- **`expires`** — brings it back for review while it is still cheap to reconsider. Without a date the
  list only ever grows.

## Where it lives

In one file, versioned, reviewed like code — not scattered as comments through the source. A central
list can be counted, sorted by expiry, and diffed; comments in fifty files cannot, and nobody has
ever read all of them at once.

The waiver is also *outside* the file it excuses, which is the property that makes the digest work:
a suppression that lives in the file cannot notice the file changing.

## An expired waiver is not an alarm

It is a **prompt to look again**, and the finding is reportable until it is renewed or fixed. Two
outcomes are fine: renew with a fresh digest and a new date, or fix it. The outcome that is not fine
is renewing without re-reading, which is how a list of decisions becomes a list of habits.

## The direction nobody checks

Scanners are usually watched for new findings. Watch the other direction too: a scan reporting
**fewer** findings than the last run means either something was fixed, or something stopped being
scanned. A rule that no longer loads, a path that fell out of the include list, a scanner that failed
and exited zero — each of those looks exactly like progress.

A drop in findings with no corresponding fix in the diff is a finding of its own.
