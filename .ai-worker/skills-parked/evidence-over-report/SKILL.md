---
name: evidence-over-report
description: >-
  What a step claims and what happened are separate records, and only the second can be checked —
  a result read from a tool's own output, raw evidence kept beside any derived view, that view
  reproducible by anyone. ACTIVATE when writing a report, a run record, or anything read later as
  proof. Triggers on "report the results", "summarise the run". MUST NOT let a claim stand as
  its own evidence: a model asked what it did can describe things it did not do.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The rule

**A report is a claim. Evidence is what makes it checkable.** They are different artefacts, they are
produced by different things, and merging them destroys the only property that matters — that
somebody who was not there can tell whether the claim is true.

The concrete form: a test result is read from the runner's own output, a commit sha from `git`, a
push from the remote's response, a check verdict from the code host's API. **Never from a sentence
the executor wrote about them.** A model asked to describe its tool calls can describe ones it did
not make, and it does so most convincingly when it is confident the work went well.

## Raw first, derived second

Record what happened as it happens, in an append-only form, without interpreting it. Compute the
readable view afterwards, from that record, with a function anyone can re-run.

Three properties make this worth the second step:

1. **The derived view is reproducible.** When the summary and the raw record disagree, there is
   something to re-run and a definite answer. Without it, the disagreement is unresolvable and the
   more readable artefact wins by default.
2. **The hot path stays cheap and hard to break.** Writing an event is not the place to decide what
   it means.
3. **The interpretation can be fixed later.** A bug in the reducer is repaired and re-run over old
   records. A bug in an interpretation written at record time has destroyed the input.

## Two invariants that are easy to miss

**The payload exists before the event that refers to it.** Write the artefact, flush it, then write
the line pointing at it. The other order leaves a dangling reference every time a run dies between
the two — and a resume that follows the reference finds nothing, which is the shape of a corruption
that only appears under a crash.

**Evidence is evidence, not proof that the model saw the same bytes.** A recorded prompt is what was
assembled; it is not a guarantee the provider received it unaltered, and a recorded tool result is
not proof of how the model read it. Say what the record establishes and stop there — an overclaimed
record is worse than a modest one, because it will be trusted for something it cannot support.

## Recording must never break the run

Diagnostic writing is best-effort and its failure changes nothing about the outcome. A run that
aborted because a trace file could not be written has traded the work for the notes about the work.

The inverse is not true, and the asymmetry is the point: a **verification** that cannot run is a
failure, because its whole output is an assurance. A **record** that cannot be written is a gap, to
be reported. Confusing which of the two you are writing produces either a fragile pipeline or a
silent one.

## Failing rather than inventing a placeholder

When the derived view cannot be computed — a missing root, an inconsistent sequence — it fails and
says so. It does not emit a plausible object with a gap filled in. A view with an invented field is
indistinguishable from a real one, and the whole reason for computing it separately was that it could
be trusted.
