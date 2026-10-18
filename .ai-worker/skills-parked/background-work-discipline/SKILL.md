---
name: background-work-discipline
description: >-
  Work moved off the request path — a queue consumer, a scheduled job, a deferred task — and what
  it owes that a request does not: an owner for its failures, a bound on its retries, and a record
  that it ran. ACTIVATE when moving work into the background, and when something was supposed to
  happen and did not. Triggers on "do it asynchronously", "background job", "cron",
  "the email never arrived". MUST NOT enqueue work whose failure reaches nobody — a request that
  fails tells its caller, and a background task that fails tells the logs.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## What changes when work leaves the request path

A failing request tells its caller immediately, and somebody is holding the other end. A failing
background task tells a log file, and the person who cared has already gone.

So everything moved to the background acquires obligations it did not have in the request, and each
of them is a thing to decide rather than a default to inherit.

## The four obligations

**An owner for failures.** Not "it is logged" — a place the failure *arrives*: a dead-letter queue
somebody reads, an alert, a status on the record the work was about. A background failure with no
destination is a silent one, and silent means it is discovered by a customer.

**A bound on retries.** Retries are not free and they are not always safe. A bounded count, backoff
with jitter, and a terminal state after the bound — because a task retried forever is
indistinguishable from a working system that is very slow, and it consumes a worker permanently.

**A record that it ran.** Not only that it failed. The most common background bug is that a job
**stopped being scheduled** — a renamed queue, a changed cron expression, a worker that never starts
— and nothing reports the absence of work. A heartbeat, or a last-run timestamp somebody watches,
turns that from invisible into a metric.

**Idempotency.** At-least-once delivery is what most queues actually promise, so a task will run
twice. If running twice is not safe, the safety comes from the task rather than the queue — see
`idempotent-external-effects`.

## The payload carries an identifier, not a snapshot

Enqueue **which** record, not the record's contents. Between enqueue and execution the world moves:
the row is updated, the user cancels, permission is revoked. A snapshot in the payload acts on a
state that no longer exists, and does so confidently.

The corollary is that the task must handle the record being gone or changed, and the honest handling
is usually to stop and record why rather than to guess.

## Ordering is not guaranteed unless something guarantees it

Two tasks enqueued in order run in either order, and after a retry, in the wrong one. Where order
matters, it has to come from somewhere — a single-consumer queue, a sequence number the task checks,
a state machine that rejects an out-of-order transition.

The bug this produces is a reliable one: it works for months and fails on the day the queue is busy.

## Before moving it at all

A request that is slow because it does three things does not become fast by hiding one of them; it
becomes a request that *appears* fast and a piece of work whose completion nobody observes. That
trade is right when the caller genuinely does not need the result — and wrong, expensively, when the
caller needed it and the interface no longer says so.
