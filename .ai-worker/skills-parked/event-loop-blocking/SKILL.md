---
name: event-loop-blocking
description: >-
  Work that blocks a cooperative runtime stalls every other task on it, not only the one doing it
  — a synchronous client, a file read, DNS, crypto, a large parse. Also the fire-and-forget task
  whose failure nobody observes. ACTIVATE when writing or reviewing async code, and when latency
  is high while CPU is idle. Triggers on "async", "await", "the event loop",
  "requests are slow". MUST NOT call a synchronous library from a coroutine because it usually
  returns quickly.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The shape of the failure

In a threaded server a slow call makes **that request** slow. In a cooperative runtime — asyncio,
Node, tokio's single-threaded runtimes — a call that does not yield makes **every** in-flight request
slow, because none of them can run until it returns.

The symptom therefore appears nowhere near the cause. Latency rises on endpoints that touch nothing
in common, CPU is idle, the profiler shows nothing hot, and the actual culprit is one synchronous
call in a rarely-used path. In a service running many projects from one process, that is one
project's slow disk becoming every project's outage.

## What blocks, and it is more than IO

- **A synchronous client** — a database driver, an HTTP library, an SDK — called from a coroutine.
  The commonest, because it works in a test with one request.
- **File reads and writes**, including the small ones. A config read on a network filesystem is a
  network call wearing a filename.
- **DNS**, inside a hostname resolution that looks like a local operation.
- **Crypto and compression**: hashing a large file, key derivation (deliberately slow by design),
  gzipping a payload.
- **`time.sleep`** rather than the runtime's sleep. It blocks the loop for exactly as long as asked.
- **A subprocess waited on synchronously.**
- **A large JSON parse or serialise.** Pure CPU, no IO, and it holds the loop for its whole duration.

## Getting it off the loop

1. **Use the async client** where one exists. This is the answer often enough to try first.
2. **Run it in an executor** — a thread pool for IO-bound work, a process pool for CPU-bound. Bound
   the pool, or a burst creates unbounded parallelism against something that has its own limits.
3. **Move it out of the request path.** Work that does not need to finish before the response should
   not be in the coroutine that produces the response.

## The other half: a task nobody is waiting on

Spawning a task and not holding its result loses two things at once. **The exception disappears**,
often into a message on shutdown that nobody reads; and **nothing waits for it**, so it may be
cancelled mid-write when the process exits.

Use the runtime's structured concurrency — a task group, a scope, a nursery — so a child's failure
propagates and the parent cannot leave without it. Where a genuinely detached task is required, it
gets an explicit owner: something holds a reference, something logs its exception, and something
cancels it on shutdown.

## Finding it in an unfamiliar repository

Grep for synchronous clients imported in files that also define coroutines; that catches most of it
in one pass. Where the runtime offers a **debug mode that warns on a slow callback**, turn it on in
the test suite — it names the call site, which is the part that is hard to find by reading.

The measurement that distinguishes this from ordinary slowness: **latency rising while CPU stays
low**. Requests are waiting rather than working, which is what a stalled loop looks like from a
dashboard.
