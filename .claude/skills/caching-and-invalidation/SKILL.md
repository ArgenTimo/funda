---
name: caching-and-invalidation
description: >-
  Adding a cache, and the two failures that follow it — stale data nobody notices, and a key that
  collides across tenants or users. Covers what a key must contain, expiry against invalidation,
  and the stampede when many callers miss at once. ACTIVATE before adding a cache, and when a
  value is wrong only sometimes. Triggers on "cache this", "it is slow", "stale",
  "clear the cache". MUST NOT cache a value whose key omits anything the value depends on — a key
  missing the tenant serves one customer's data to another.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The key must contain everything the value depends on

This is the whole discipline, and the failure is the worst one in the area.

If a value depends on the user, the tenant, the locale, the permission set or a feature flag, then
**every one of those is in the key**. A key that omits the tenant serves one customer's data to
another — a data breach produced by an optimisation, and one that appears only under concurrency,
which is why it survives testing.

Write the key derivation next to the thing it caches, name every input, and treat adding a dependency
to the value as a change that must add it to the key. That last step is the one that gets missed:
somebody adds a `locale` parameter to a function whose result is cached, and the cache now serves the
first caller's language to everybody.

## Expiry and invalidation answer different questions

**Expiry** says "this may be up to N seconds stale". It is a bound on wrongness, it requires no
coordination, and it is almost always the right first mechanism.

**Invalidation** says "this is wrong now". It is correct and it is hard, because it needs every
writer to know every cache — and the writer added next quarter will not.

Prefer expiry, and pick the interval from **how stale the value may be** rather than from how often
it changes. If no staleness is acceptable, that is a signal not to cache rather than a reason to
build invalidation.

Where invalidation is genuinely required, prefer keys that make it unnecessary: include a version or
a content hash in the key, so a new value has a new key and the old one simply ages out. Nothing has
to be deleted, and nothing has to know.

## Two stale kinds, and only one is visible

A cache serving old data looks exactly like a cache serving current data. There is no error, no
warning, and the report says the value was read successfully.

So a cached value carries **when it was computed**, and anything that reports it says so. "The status
is green, as of four minutes ago" is a different claim from "the status is green", and in an incident
the difference is the entire question.

## The stampede

Many callers miss at once — a deploy, a restart, a popular key expiring — and all of them recompute
the same expensive value simultaneously. The load spike is not on the cache; it is on the thing the
cache was protecting, which is now receiving its worst traffic in its least healthy moment.

Mitigations, cheapest first: jitter the expiry so keys do not expire together; let one caller
recompute while others serve the stale value; and pre-warm the keys that matter after a deploy.

## Before adding one at all

**Measure.** A cache is a second source of truth with its own bugs, its own memory, and its own
failure modes, and it is added most often to a system nobody profiled. If the slow thing is one
unindexed query, the index is smaller, faster and cannot serve the wrong customer's data.
