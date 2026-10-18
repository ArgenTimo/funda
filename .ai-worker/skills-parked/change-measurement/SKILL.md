---
name: change-measurement
description: >-
  Establishing whether a change to a prompt, a skill or a heuristic improved anything — a fixed
  set of cases, a metric chosen beforehand, and the honesty that a small difference on a small
  sample is noise. ACTIVATE before editing a prompt or a rule to make it better. Triggers on
  "improve the prompt", "this should work better", "tune the rule". MUST NOT report an
  improvement from a single before-and-after run: a change adopted on an anecdote is unremovable.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The failure this exists for

A prompt or a heuristic is edited to fix a case somebody noticed. It fixes that case. It is kept.

Nothing established that it helps in general, and nothing will: the next person sees a rule that
looks considered, and removing it would require evidence that was never gathered for adding it. Over
a year a prompt becomes a sediment of patches, each addressing one remembered failure, several
contradicting each other, and none removable.

**The asymmetry is the whole problem.** Adding costs one edit; removing costs an argument.

## What has to exist before the change

**A set of cases**, fixed in advance, that includes the failure you are fixing **and cases that
already work**. Without the second half you cannot see the cost, and there usually is one — a rule
that fixes an edge case by making the common case more cautious is a net loss that a
one-case-comparison cannot show.

**A metric decided beforehand.** Which output counts as correct, checked mechanically where possible.
Deciding afterwards is how a change gets judged by the definition that flatters it, and nobody does
that deliberately — it is what "it does look better" means.

**The current number.** A baseline measured before the edit, not remembered from last week.

## Sampling makes small differences meaningless

A model's output varies between identical runs. So:

- **run each case several times**, not once. One run per case measures the sampler.
- **a difference smaller than the run-to-run variation is not a result.** Twelve of twenty against
  eleven of twenty is nothing at all, and reporting it as an improvement is how noise becomes policy.
- **the same cases, the same conditions, both sides.** A comparison across a model version change, a
  changed context, or a different set of cases is not a comparison.

## The honest outcomes

There are four, and three of them are useful:

- **it helped** — with the numbers, the case count, and the variation;
- **it did not help** — and the change is reverted, which is a good day's work and the one people
  fail to report;
- **it helped here and cost something there** — the most common real result, and the one that needs
  a person, because it is a trade rather than a fix;
- **the sample was too small to tell** — an honest answer, and it means the change is unproven rather
  than proven good.

Only the last two look like failures, and neither is.

## When measurement is not worth it

Sometimes it genuinely is not: a typo, a contradiction, a factually wrong statement in a prompt.
Those are **corrections**, not improvements, and the test is whether you can name what was *wrong*
rather than what is now *better*.

If you can only say the new version seems better, it is an improvement, and an improvement without a
measurement is a preference that will be inherited as a rule.
