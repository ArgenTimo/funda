---
name: closed-enum-sync
description: >-
  A closed set of values — severities, statuses, verdicts, stop reasons — appearing in more than
  one place, and the check that keeps the copies from drifting: the prompt, the code, the schema,
  the document. ACTIVATE when adding a value to such a set, or when a value arrives that nothing
  recognises. Triggers on "add a status", "new severity", "unknown kind". MUST NOT add a value
  in one place and leave the others — a set stated in three places is checked in none.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The failure

A closed set of values lives in several places at once: the document that defines it, the prompt that
tells a model which values exist, the code that validates or maps them, and often a database
constraint. They are written independently, they drift, and **nothing compares them**.

The drift is silent in the direction that costs most. A prompt naming a value the code does not
recognise means the model emits it and the value is dropped, defaulted, or rejected — and the run
continues with a report that says something the code never stored. Nobody sees a failure; they see a
category that is mysteriously always empty.

## Why closed, and why small

An open set cannot be counted. If any string is a `kind`, then "how often is a review blocked for a
missing test" has no answer, because half the runs said `missing_test`, some said `no_test`, and one
said `test coverage insufficient`. Every dashboard built on it is a guess.

So: closed, small, and each value must be one the reader can act on **differently**. A value that
leads to the same handling as its neighbour is a synonym, and synonyms are how a closed set becomes
an open one a year later.

`unknown` is a member, not an absence. A value the system cannot classify has to be representable, or
the classifier will pick the nearest fit and the record will be confidently wrong.

## Adding a value

It is one change touching every copy at once, in one commit:

1. the document that defines the set, with what the new value **means** and how handling differs;
2. the prompt, so the model knows it exists — a value the prompt never names will never be produced;
3. the code that validates, maps or dispatches on it;
4. the storage constraint, if there is one;
5. the check below, if it enumerates the values itself.

Skipping any one leaves a value that exists on paper and vanishes in practice.

## The check

Extract the set from each place it appears and compare them. Where the sets are written in different
syntaxes — a Python literal, a markdown table, a JSON schema `enum` — extract each with a small
reader rather than restating the values in the test, because a test carrying its own fourth copy has
added to the problem it was written to solve.

Then assert set **equality**, in both directions. One direction alone passes on the failure that
matters: a value in the prompt and not the code, which is a value the model will emit and the system
will drop.

## The unrecognised value at runtime

When one arrives anyway — a model output, an external system, an older record — it is neither dropped
nor accepted. Map it to `unknown`, record the original string, and report it. A dropped value is data
loss the record cannot show; an accepted one corrupts the closed set that made counting possible.

Where a default is unavoidable, it is **the weakest claim**, never the strongest. An unrecognised
confidence becomes `low`, not `high`; an unrecognised severity becomes advisory, not blocking. The
strongest value is the one that stops a human from looking, so it is never the one a typo produces.
