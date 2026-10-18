---
name: idempotent-external-effects
description: >-
  An action outside this process — a comment posted, a branch pushed, a payment taken — may have
  succeeded even when the call reported failure, so a blind retry duplicates it. Covers
  idempotency keys, and the rule that an in-flight effect is failed on restart rather than
  replayed. ACTIVATE when writing a retry or a resume path. Triggers on "retry", "resume the run"
  , "at least once". MUST NOT retry an effect that cannot be made idempotent — a duplicate is not
  a smaller failure than a missing one.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The asymmetry that makes this hard

A failed call has two possible histories and the caller cannot tell them apart:

- the request never arrived — retrying is correct;
- it arrived, succeeded, and **the response was lost** — retrying duplicates.

A timeout, a dropped connection and a crash between the call and the write that records it all
produce the second case. The error says nothing about which one happened, because from inside the
process they are identical.

## Three ways out, in order of preference

**1. Make the effect idempotent.** Send a key the receiver deduplicates on, derived from the *work*
rather than from the attempt: the run id plus the phase, the ticket plus the artefact. A key that
includes a timestamp, a random value or an attempt number defeats the mechanism — every retry gets a
fresh key and every retry is a new effect.

**2. Make it findable.** Where no key is supported, mark the effect so it can be recognised. A
comment carries a marker; a branch has a deterministic name; a pull request is found by its head
sha. Then the retry path is *look, then act*, and the lookup is the idempotency.

**3. Fail it and report.** Where neither is possible, an in-flight effect on restart is **failed**,
not replayed. That is the honest outcome: a run that says "this may or may not have happened, and
here is how to check" is recoverable. One that quietly retried and posted a second comment has
created a mess in a client's tracker that nobody knows to look for.

## The resume rule

> On restart, an effect that was in flight is **durably failed, never replayed.**

Because the record of "in flight" is exactly the state where the outcome is unknown, and the only
safe reading of unknown is to stop and say so.

The corollary shapes the write order: **record the intent before acting, record the outcome after.**
A crash between intent and action leaves a record saying "attempted, outcome unknown", which is the
truth and is actionable. Recording only afterwards makes a crash indistinguishable from never having
tried.

## What must never be retried automatically

- **A merge, a release, a payment, a message to a person.** The cost of doing it twice is not
  proportional to the cost of doing it once.
- **Anything whose success cannot be checked.** If there is no way to ask "did this happen", there is
  no way to retry safely; there is only guessing with consequences.
- **A whole batch, because one item failed.** Retry the item. Re-running a batch turns one uncertain
  effect into an uncertain effect for every item that already succeeded.

## Testing it

The case that matters is not "the call failed". It is **"the call succeeded and the caller did not
find out"** — kill the process between the effect and the record, restart, and assert nothing
happened twice. A retry path with no such test is a retry path nobody has established the behaviour
of, and it will first be exercised during an incident.
