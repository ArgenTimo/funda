---
name: performance-claims
description: >-
  Saying something is faster, and what has to be true for that to be a fact rather than an
  impression — a measurement of the thing that matters, at a size that matters, against a baseline
  measured the same way. ACTIVATE before optimising, and before reporting an improvement. Triggers
  on "make it faster", "this should be quicker", "optimise", "performance". MUST NOT report an
  improvement without a before and an after measured under the same conditions — and MUST NOT
  optimise a path nobody has shown to be the slow one.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Measure first, and measure the right thing

The slow part is almost never where it feels like it is. An optimisation applied without a
measurement is a change that adds risk and complexity for an effect nobody has established — and it
is unreviewable, because "faster" cannot be checked.

The measurement has to be of **what a user waits for**, not of what is easy to time. A function made
three times faster, holding two percent of the request, is a rounding error dressed as a result.

## What makes a comparison honest

- **The same conditions on both sides.** Same machine, same data volume, same warm or cold state.
  A comparison across a laptop and a runner is not a comparison.
- **A realistic size.** Almost every performance property is a function of volume, and the
  development dataset has none. An optimisation measured on fifty rows says nothing about fifty
  million, and can invert.
- **Several runs, and the variation reported.** A single pair of numbers cannot distinguish an
  improvement from noise, and the first run of anything is measuring a cold cache.
- **A distribution, not a mean.** The mean hides the tail, and the tail is what users experience and
  what times out. Report a high percentile beside it.

## State what it cost

Almost every optimisation buys speed with something: memory, complexity, a cache that can be stale, a
denormalised field that can diverge, an index paid for on every write. Naming the cost is what makes
the change reviewable — and sometimes the cost is the finding, because the trade is not worth it.

## The measurement that lies

**A benchmark that optimises away.** Code with no observed result can be removed entirely by a
compiler or a runtime, and the loop that appears infinitely fast is measuring nothing.

**A warm cache.** The second run of anything is faster. Where a cache exists, measure both states and
say which is being reported.

**One machine, once.** Modern machines vary by more than most claimed improvements: thermal
throttling, a noisy neighbour, a background process.

And the rule that catches the rest, which is the same one `observability-discipline` states about
metrics: **when a number is suspiciously good, suspect the measurement first.** A tenfold improvement
from a small change is usually a benchmark that stopped doing the work.
