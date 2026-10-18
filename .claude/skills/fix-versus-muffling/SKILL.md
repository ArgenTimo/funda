---
name: fix-versus-muffling
description: >-
  Telling a repair from a suppression — the catch that swallows, the assertion loosened to fit,
  the retry over a determinism bug, the test narrowed to the passing case. ACTIVATE the moment a
  failing check turns green, and in review of any diff touching a test or an error path. Triggers
  on "make the test pass", "handle the exception", "add a retry", "increase the timeout". MUST
  NOT accept a green gate as evidence the defect is gone: name what would now fail if it came
  back, or report a suppression.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The failure this exists for

An executor is told a test is failing. It makes the test pass. Every gate goes green, the diff is
small and plausible, and the defect is still there — now with something in front of it.

This is the hardest class for an automated pipeline to catch, because **every downstream check
agrees**. The suite is green because the suite was the thing that was changed. A reviewer skimming a
short diff sees an error being handled.

## The five shapes

| Suppression | What it looks like | What it did |
|---|---|---|
| The swallowing catch | `except Exception: pass`, or a log-and-continue | the failure still happens, and nothing downstream knows |
| The loosened assertion | `assertEqual` becomes `assertIn`, an exact value becomes a range | the test now passes for the wrong output too |
| The retry over a determinism bug | a wrapper that tries three times | a race or an ordering bug now fails one time in ten, in production |
| The raised timeout | 5s becomes 30s | the slow path is still slow, and the budget it broke is now invisible |
| The narrowed test | a case removed, a parametrisation trimmed, a skip added | the failing input is no longer an input |

Each of these is also, sometimes, **the correct change**. That is what makes the class hard, and why
the test below is about evidence rather than about shape.

## The question that settles it

> **What would now fail if the defect came back?**

A repair has an answer: a specific assertion, a constraint, a type, a check. Name it.

A suppression has no answer, or the answer is the thing that was just changed. If the only thing
standing between the defect and production is the code you edited to make the symptom stop, that is a
suppression regardless of how reasonable it looks.

Two follow-ups that catch the remaining cases:

- **Is the original failing input still an input?** If it was deleted, parametrised away, or skipped,
  the defect was not fixed — the question was withdrawn.
- **Does the error still reach someone?** A caught exception that is logged at debug and returns a
  default has not been handled; it has been hidden from the only party who could act on it.

## When a suppression is the right change

Sometimes it is, and then it is **declared** rather than disguised:

- a retry is correct for a genuinely transient dependency — and the retry has a bound, a log, and a
  metric, so the rate is visible instead of absorbed;
- a wider assertion is correct when the narrow one over-specified — and the commit says which
  property is being asserted now, and why the extra freedom is safe;
- a skip is correct for an environmental failure — and it names the condition and points at the
  `known-failure-signatures` row that establishes it, rather than being unconditional.

The rule is the same in all three: **the report says a suppression happened.** A run that went green
because a check was loosened is not the same as a run that went green, and the difference belongs in
the pull-request body where a human can weigh it.

## In review

A diff that touches a test and the code it tests in the same commit is not automatically wrong, but
it is the shape worth reading closely — the two halves can be made to agree with each other while
both drift from the requirement. Read the test change against the *ticket*, not against the code.
