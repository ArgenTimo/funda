---
name: bounded-continuation
description: >-
  When to keep going and when to stop, for work nobody is watching — an iteration bound, a closed
  set of stop reasons, a plateau where the tree stops changing, and a fuse for repeated failure.
  ACTIVATE before any loop that repeats until something is satisfied. Triggers on "try again",
  "keep going until", "retry the fix". MUST NOT stop without naming which bound was reached, and
  MUST NOT treat an unchanged worktree as progress.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Two failures that look the same from outside

**No progress.** The loop runs, the tree does not change, and each iteration reasons about the same
state. Nothing errors. The cost accumulates and the transcript looks busy.

**Repeated failure.** Every iteration errors, or produces an invalid call, or fails a check. There is
plenty happening and none of it advances.

They need different detectors, because **each is invisible to the other's**. An agent can make real
progress while failing every third tool call, and can fail to progress with no error at all.

## The plateau detector

Hash the state that is supposed to change — the worktree, the file set, the failing-test list — after
each iteration. Two consecutive identical hashes mean the last iteration did nothing, and the loop
stops with that as the reason.

This catches the expensive case a bare iteration cap does not: an executor with a cap of five that
plateaus at iteration two spends three iterations producing nothing, and the cap reports "exhausted"
as though it had been working.

## The repeated-failure fuse

Count **consecutive** failures over a closed, small reason set — an API error, an invalid tool call,
a failed check. Consecutive, because a single failure among successes is ordinary; a run of them is
not. A success resets the counter to zero.

Three properties make the fuse trustworthy rather than decorative:

- **the reason set is closed and small**, so the count is attributable to something;
- **the default and the exception path both stop** — no callback configured stops, an error inside
  the decision stops. A fuse whose failure mode is "continue" is not a fuse;
- **the limit-reached signal fires before the decision and regardless of it**, so how often the fuse
  is hit stays measurable even when something always chooses to continue.

## Identical-call detection

The cheapest signal and the most embarrassing to miss: the same tool called with the same arguments,
repeatedly. Compare a canonical signature with **sorted keys**, so two calls that differ only in
argument order still match.

Two thresholds, not one. The soft threshold fires **exactly once** — on equality, not on
greater-or-equal — and surfaces a note without stopping. A nudge repeated every iteration is itself
context pollution and trains the model to ignore it. The hard threshold stops.

## Every stop names its reason

A closed set, because a stop reason nobody can count is a stop reason nobody can act on:

| Reason | What happened |
|---|---|
| `satisfied` | the goal was met. The only good one |
| `plateau` | the state stopped changing |
| `repeated_failure` | the consecutive-failure fuse blew |
| `identical_calls` | the same call, over and over |
| `iteration_cap` | the bound was reached with work still outstanding |
| `budget` | tokens or wall-clock ran out |

`satisfied` and everything else are different outcomes and must be reported as such. A loop that
reports "finished" for all six is a loop whose result nobody can trust.

## The stop message is for whoever comes next

State the counts, which bound was reached, and — critically — **whether state was preserved and how
to resume**. A stop that says only "limit reached" turns a recoverable pause into an investigation.
