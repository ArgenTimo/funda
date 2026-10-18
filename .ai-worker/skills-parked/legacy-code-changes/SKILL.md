---
name: legacy-code-changes
description: >-
  Changing code with no tests and no seams — characterising the current behaviour before altering
  it, and treating every oddity as load-bearing until shown otherwise. ACTIVATE when the code to
  change has no tests covering it. Triggers on "no tests for this", "legacy", "nobody knows why"
  . MUST NOT treat behaviour that looks wrong as a bug without evidence: a silent fix of a
  deliberate oddity is a defect introduced by cleaning up.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Untested code has no specification, only behaviour

You cannot know what it is *supposed* to do. You can only find out what it *does*, and then keep
doing it — except in the one place the ticket asks you to change.

So the order is the opposite of ordinary work. **Characterise first, then change.**

## A characterisation test asserts what happens, not what should

Call the code, observe the output, assert exactly that — including the parts that look wrong.

```
# Not "the total is correct": the total is 4.30 for this input, today.
# Whether that is right is a separate question and not this test's.
assert total(order) == Decimal("4.30")
```

The test's purpose is not to prove the code correct. It is to make a change **visible**: with it in
place, an edit either preserves the behaviour or fails the test and tells you which behaviour you
changed. Without it, the same edit is silent in both cases.

Write these for the paths the ticket touches, not for the whole file. The goal is a safety net under
the work, not coverage.

## Every oddity is load-bearing until shown otherwise

A rounding that looks wrong, a special case for one customer, a field written and never read, a
delay before a call. Each is one of:

- a deliberate fix for something you cannot see from here;
- a workaround for a system that is still broken;
- a genuine defect nobody noticed.

**They are indistinguishable by reading.** `spec-archaeologist` is how you tell: the commit that
introduced it, the pull request that discussed it, the ticket it closed. If it was deliberate, the
reason is usually one sentence and it will be about a system, not about style.

If nothing explains it, the honest report is *"this looks wrong, nothing records why, and I left it"*
— not a silent cleanup. A defect introduced by tidying is the most expensive kind, because the diff
looks like an improvement and the reviewer agrees.

## Where a seam is missing

Untestable code usually has one shape: a hardcoded clock, a constructor that opens a connection, a
global read at import. To test it, something has to change — and **that change is a design decision
that belongs to whoever owns the code**, not a step to take while passing through.

Report it: the seam that is missing, the smallest change that would create one, and what it would
let you test. Where the ticket cannot be done without it, that is a scope finding rather than a
refactor to perform quietly.

## Keep the two changes separate

The behaviour-preserving change and the behaviour-altering one go in **different commits**, in that
order. A reviewer can then read the second one against the first, and a bisect can land between them.

A single commit that both restructures and alters is unreviewable: every line is a candidate for the
bug, and the person reading it has to reconstruct which half you meant.
