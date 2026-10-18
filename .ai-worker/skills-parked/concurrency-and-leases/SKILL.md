---
name: concurrency-and-leases
description: >-
  Two workers doing the same job at once, and what actually prevents it — a lease with an expiry,
  a unique constraint, a conditional write — as against a flag that is checked and then set.
  ACTIVATE when writing anything that must run once, a scheduled job or a resume path. Triggers on
  "only one at a time", "the job runs twice", "lock", "already running". MUST NOT use a
  read-then-write flag as a lock: the gap between the two is where the second worker fits.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The gap

```
if not is_running():      # a moment passes here
    set_running()         # and a second worker fits in it
    do_the_work()
```

This is correct in every test, because tests do one thing at a time. It fails at the moment two
things happen at once, which is the moment there is load, which is the moment it matters most.

The check and the claim must be **one operation** that the storage layer performs atomically.

## What actually holds

**A unique constraint.** The claim is an insert; the second worker gets a constraint violation. The
database does the arbitration, and no amount of application-level cleverness is involved. Partial
unique indexes make this precise: *one running run per project* is a unique index on the project,
restricted to rows whose status is running.

**A conditional update.** `UPDATE … SET owner = me WHERE owner IS NULL` and check the affected-row
count. One row updated means you own it; zero means somebody else does.

**A lease with an expiry**, when the work outlives a single transaction. The claim is a row with an
owner and a deadline, and the owner renews while working.

What does not hold: a flag in memory (there are several processes), a file lock (only within one
filesystem, and not after a crash), a check followed by a write, and "the scheduler only runs one".

## A lock that cannot expire is a lock that will hang

This is the failure that follows the first one, and it is worse because it is quiet: a worker takes
the lock and dies. No release. The work never runs again, and nothing errors — the system is simply,
permanently, doing nothing, and it looks like an absence of work rather than a failure.

So **every lease has a deadline**, and taking a lease means taking an expired one as well as an
unclaimed one. The holder renews while it works, which is what makes a long job distinguishable from
a dead one.

Choose the lease duration against **how long a renewal cycle takes**, not against how long the job
takes. Too short and a slow-but-alive worker loses its lease to a competitor; too long and a dead
worker blocks the queue for that long.

## Losing a lease mid-work

The holder must check. A worker whose lease expired and was taken by another is no longer the owner,
and the correct behaviour on noticing is to **stop and report**, not to finish and write.

A write from a former owner is the worst outcome of the whole area: two workers both believed they
were the one, and the record shows one result with no sign that another existed.

## Testing it

Not by reasoning. Run two workers against one target concurrently, many times, and assert exactly
one did the work. A concurrency mechanism argued about but never raced is an assumption, and the
argument is always convincing — that is why the bug shipped.

Then test the two failures that follow: **a holder that dies** (kill it, assert the lease expires and
another takes it) and **a holder that survives past its lease** (assert it notices and stops).
