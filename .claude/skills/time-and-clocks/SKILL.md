---
name: time-and-clocks
description: >-
  Code that reads a clock, computes a deadline or stores a moment, and the failures that appear
  only in another timezone, on another day, or when a clock moves. ACTIVATE when writing anything
  with a date, a duration, an expiry or a schedule. Triggers on "expires", "timeout", "schedule"
  , "timestamp", "it passed yesterday". MUST NOT measure elapsed duration with a wall clock — it
  moves backwards, and a negative duration becomes a timeout of zero or a very long one.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Two clocks, and using the wrong one is the classic bug

**The wall clock** answers "what time is it". It is adjusted — by NTP, by a leap second, by a
container starting with a wrong clock and correcting. It moves **backwards**.

**The monotonic clock** answers "how long since". It only increases and has no relation to calendar
time.

Measure a duration — a timeout, a retry backoff, a rate limit, a benchmark — with the monotonic
clock. Two wall-clock readings subtracted give a negative number when the clock is adjusted between
them, and a negative duration usually becomes either an immediate timeout or one of several billion
seconds, depending on whether the type was signed.

Store a moment — an expiry, a created-at, a schedule — with the wall clock, because it is a
calendar fact that must survive a restart.

## Storing an instant

**UTC, with an offset, in a format that sorts.** Not a local time, not a naive timestamp, not "the
server's timezone", which is a property of a machine that will be replaced.

A naive timestamp is the one that keeps costing: it is right on the machine that wrote it, wrong
everywhere else, and there is no way to tell afterwards which zone it meant. If a value has no
offset and no documented zone, its meaning is lost, and no later code can recover it.

**A date is not an instant.** A birthday, a billing period and a public holiday are calendar
concepts; converting them to an instant picks a zone and introduces an off-by-one that appears only
for users on the other side of a boundary.

## The tests that fail in December

- **Today, in a fixture.** A test built on `now()` passes when written and fails on the last day of
  a month, on a leap day, or when the suite runs at 23:59 and a computed "tomorrow" is two days away.
- **A hardcoded year.** It works for a while.
- **The runner's timezone.** A test that passes in UTC and fails in UTC+13, which is where the CI
  runner is not and where a developer is.

The fix is a **clock the code takes as an input** rather than reads from the module: pass it, inject
it, or read it through one seam the test can control. Then a date-dependent test is a test with a
date in it, which is a fixture rather than a hazard. And if the code has no such seam, adding one is
a design change — worth reporting rather than working around with a sleep.

## Never sleep to synchronise

A sleep in a test is a bet that a machine under load will be as fast as yours. Wait for the
**condition** — the file exists, the status changed, the queue is empty — with a bound and a clear
failure when the bound is reached. A suite full of sleeps is slow when everything works and flaky
when anything is slow, which is the worst of both.

## Two more that only appear with real data

**Daylight saving.** Adding "one day" to a local time is not adding 24 hours, twice a year. Where a
schedule means "every day at 09:00 local", it must be computed in the local zone rather than in
seconds.

**A duration is not a number.** `timeout=30` is thirty of something. Where the type system can carry
the unit, let it; where it cannot, the name does: `timeout_seconds`, not `timeout`. Most unit
mistakes are found by their factor of a thousand, in production, under a name that never said.
