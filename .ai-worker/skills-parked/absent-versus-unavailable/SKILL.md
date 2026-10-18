---
name: absent-versus-unavailable
description: >-
  A thing that is not there and a thing that could not be read are different facts, and collapsing
  them turns a transient failure into a permanent-looking conclusion. ACTIVATE when a load, fetch
  or read can fail and the caller continues. Triggers on "not found", "returns empty",
  "no config", "the API was down". MUST NOT let a failed read render as an empty value: an
  unreachable source contributes `unavailable`, never silence.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The distinction

**Absent** is a fact about the project: this repository has no architecture document, this ticket has
no acceptance criteria, this endpoint has no auth requirement. It is a real answer and reasoning may
proceed on it.

**Unavailable** is a fact about this attempt: a timeout, a 503, a permission error, a rate limit. It
says nothing about the project at all.

Rendered the same way — as an empty string, an empty list, a missing key — they become
indistinguishable, and everything downstream treats a network blip as a property of the codebase.

## Why it matters more than it looks

The damage is not a wrong answer; it is a **confidently** wrong one, and it compounds:

- an agent that reads "no documented rule here" proceeds on its own judgement, correctly, given what
  it was told — and the rule it violated was in the document that timed out;
- a metric counting "questions the documentation cannot answer" silently starts counting outages, so
  a dependency having a bad afternoon reads as a documentation problem;
- a report says a check found nothing, when the check did not run.

Every one of these is the harness's central failure in miniature: **a check that did not happen must
never be reported as a check that passed.** This is that rule applied to reading rather than to
verifying.

## The shape

Three values, not two. A loader returns the value, `absent`, or `unavailable` — and `unavailable`
carries why.

```
load(source) -> value | absent | unavailable(reason)
```

Then the caller decides, and the decision is explicit rather than accidental:

- **absent** — proceed, and record that the source had nothing;
- **unavailable** — either retry, or proceed with the gap **named in the output**, or refuse to
  proceed at all when the source was load-bearing.

Which of those three applies is a per-source decision worth writing down once, in the profile, rather
than re-derived at each call site.

## Refusing a partial baseline

Where a set of sources is assembled into one context, an incomplete assembly must not be silently
persisted as if it were the whole. If three of four sources loaded, the result is a **partial**
context, and a step that treats it as complete produces a conclusion nobody can reproduce — the same
inputs next time will differ, and neither run will say why.

The cheap version of this discipline: the assembled context carries the list of sources that were
`unavailable`, and any report derived from it repeats that list. A reader then knows what the answer
was reasoning without.

## A rendering must not contribute silence

If a source renders to nothing, that is a defect in the renderer, not an empty contribution — an
empty rendering and a missing section look identical downstream. Render `absent` as an explicit
statement of absence, and `unavailable` as an explicit statement of the failure. Both cost one line
and both are recoverable; silence is neither.
