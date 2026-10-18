---
name: review-false-positive-curation
description: >-
  Maintains the register of findings that look like defects in this project and are not — what
  earns a row, what must never get one, and how a row is retired when its justification stops
  being true. ACTIVATE after investigating a finding and concluding it is not a defect. Triggers
  on "false positive", "that is intentional here", "known non-issue". MUST NOT record a finding
  that is correct and merely unwelcome: that is an objection, and putting it here teaches the
  reviewer to ignore the code.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why the register exists

A reviewer that is wrong three times stops being read on the fourth. The cost is not paid by the
reviewer — it is paid by **the next real finding**, which arrives to an audience that has learned to
skim. This is the same argument `static-analysis-security-triage` makes about a scanner that cries
wolf, applied to review findings.

The register is the artefact that stops the same wrong finding being re-litigated every time a
different reviewer meets the same pattern.

## What earns a row

A finding that was **investigated and found to be factually wrong about this project** — the
reviewer believed something untrue about how the code works or why it is shaped that way.

A row carries three things:

1. **what it looks like** — the shape of the finding, specific enough to match;
2. **where** — the file, directory or situation;
3. **why it is not a defect**, *naming the mechanism or document that makes it not one*.

The third is the load-bearing one. "This is intentional" is not a reason; it is an assertion in the
same voice as the finding it dismisses. "This is intentional, and `X` fails if it stops being so" is
a reason, because it can be checked and it can expire.

## What must never get a row

**A finding you disagree with.** If the finding is correct and merely unwelcome, it is `advisory`,
and the disagreement belongs in the review note's `objection` field where a human sees both sides.

The two failures point in opposite directions and only one of them is this file's business:

- a **false positive** teaches people to ignore the reviewer;
- an entry dismissing a **true** finding teaches the reviewer to ignore the code.

The second is worse, quieter, and much easier to write.

## Retiring a row

**A row outlives what it excused.** When the justification stops being true — the mechanism it cited
is gone, the file it pointed at was deleted, the convention changed — the row does not become
harmless. It becomes an instruction to ignore a finding that is now real, and nothing re-reads a
register on its own.

So each row names where its justification is enforced, and something checks that the naming still
resolves. A row whose cited file has vanished is removed and the finding becomes reportable again.

This is not hypothetical. The equivalent security register in this harness's own repository excused
credential-shaped strings in a fixture file that had not existed for some time — the row was
excusing findings in a file that was gone, and only a check caught it.

## The first rows in a new project

They usually arrive in four shapes, and knowing them shortens the first few reviews:

- a **generated or vendored directory** that reads as unreviewed code;
- a **test fixture** that reads as a hardcoded secret;
- a **compatibility shim** that reads as duplication;
- a **framework naming convention** that reads as inconsistency.

None of those is automatically a false positive. Each is a shape where the reviewer is likely to be
right about the pattern and wrong about this repository — which is exactly when investigating once
and writing it down pays for itself.
