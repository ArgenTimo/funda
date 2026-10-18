---
name: ci-failure-triage
description: >-
  A red pipeline that may not be about your change — infrastructure, a stale cache, a flaky job, a
  poisoned base branch, a resource limit — separated before a round is spent on the wrong one.
  ACTIVATE when CI fails and the local gate passed. Triggers on "CI is red", "passes locally",
  "the pipeline failed", "re-run the job". MUST NOT re-run a failed job as the first response: a
  re-run that passes hides which of the causes it was.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Passing locally and failing in CI is information, not a contradiction

It narrows the cause to something that **differs between the two environments**, and there are not
many candidates. Work through them before touching the code, because the expensive mistake here is
changing something correct to make a red thing green.

## The candidates, cheapest to check first

**Is it your change at all?** Run the same job on the base branch, or find the last run on it. A base
branch that was already red means somebody else's change landed broken and every pipeline since has
been failing for a reason that is not yours. This is the first check because it is the one that saves
the most.

**A stale cache.** Dependencies, build artefacts, compiled output. A cache keyed on something that
did not change while its contents needed to is the classic, and it presents as an error about a
version or a missing symbol that makes no sense against the code you can read. Where the job can run
without the cache, that run is the discriminating experiment.

**Infrastructure.** A registry timing out, a runner losing its network, a rate limit, a service the
job pulls. The signature is an error in a step that has nothing to do with the diff — a checkout, an
install, an upload.

**A resource limit.** Out of memory, out of disk, a job timeout. These present as a killed process
with no useful message, and the diff that triggered it may be innocent: a suite that grew past the
runner's memory fails on whichever change happened to be next.

**An environment difference.** A different language version, a different locale, a different
timezone, a case-sensitive filesystem where yours is not, missing tools. The `known-failure-signatures`
register is where the recurring ones go once established.

**Concurrency.** A test suite that passes serially and fails in parallel, or two jobs sharing a
resource. This one usually announces itself by failing in a different place each time.

**And then: your change.** Which it often is — but arriving here having eliminated the others means
the next step is directed rather than a guess.

## Why re-running first is the wrong move

A re-run that passes has told you the job is nondeterministic and has destroyed the evidence of which
cause it was. The failure is now "flaky" — a category that absorbs infrastructure faults, races and
real intermittent bugs equally, and stops anyone looking.

Re-run **after** forming a hypothesis, as the test of it, and say what it showed.

## Read the failure, not the summary

The step that reported the error is often not the step that failed. A pipeline reports the last
command's status, and the useful line is usually earlier — a warning about a version, a step that
exited non-zero into a pipe, a fallback that silently took a different path. Read the log from where
the job stopped **being ordinary**, not from where it stopped.

## What the report must say

Which cause was established, and how. "CI failed on a registry timeout in the install step, re-run
passed, no change made" is a complete outcome. "CI was flaky" is a category, and a category is not a
finding — it is where findings go to stop being investigated.
