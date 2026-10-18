---
name: resource-cleanup
description: >-
  A handle, connection, subprocess, temporary directory or lock that is not released — costing
  nothing per occurrence and everything after ten thousand, and appearing only under load or after
  hours. ACTIVATE when opening anything that must be closed, and when a long-running process
  degrades. Triggers on "open the file", "temp directory", "it slows down after a while",
  "too many open files". MUST NOT rely on a garbage collector to release an operating-system
  resource.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why it is invisible until it is not

A leaked handle costs nothing. A thousand cost nothing. Then a process hits its descriptor limit and
**every** subsequent operation fails at once — a connection, a log write, an accept — with an error
naming whatever was unlucky rather than what leaked.

So the symptom appears far from the cause, only after uptime, only under load, and never in a test
that runs one iteration. In a long-running service this is the failure that gets restarted rather
than diagnosed, quarterly, for years.

## Release on the failure path, which is where it is forgotten

The happy path usually closes what it opens. The failure path is where the resource escapes, because
an early return, a raised exception or a `break` skips the close that was written after the work.

Use the language's scoped construct — `with`, `defer`, `try-with-resources`, RAII, a `finally`.
Not a close at the end of the function, which is a close on the successful path only.

Two subtleties that survive careless use of those constructs:

- **A resource acquired inside a loop is released inside the loop**, not after it. Otherwise the
  scope is the whole loop and there are as many live handles as iterations.
- **A cleanup that can itself fail** must not mask the original error. A close that raises inside a
  `finally` replaces the exception that brought you there with one about closing.

## What leaks, beyond files

- **Connections**, when a pool is created per request rather than per process. Each pool is a set of
  sockets, and pools are exactly what nobody remembers to close.
- **Subprocesses**, when a timeout returns and the child keeps running. Kill the process group and
  reap it, or accumulate zombies.
- **Temporary directories**, when the cleanup is on the success path. In a service that writes a
  workspace per run, this fills a disk quietly and then fails everything at once.
- **Threads and tasks** that are spawned and never joined.
- **Watchers, subscriptions and timers**, which hold references to everything they capture.
- **A lock or a lease** whose release is skipped by a raise, which is the leak that stops the work
  rather than slowing it.

## A garbage collector is not a resource manager

An object holding a descriptor is freed when the collector runs, which is when **memory** is under
pressure — and a descriptor limit is reached with megabytes to spare. Reference-counted runtimes
free promptly, right up until a reference cycle, at which point the same failure returns and only in
the case that made a cycle.

## Finding it in a running system

Watch the count, not the memory: open descriptors, active connections, child processes, entries in
the temporary directory. **A number that only ever goes up is the finding**, and it is visible long
before anything breaks.

The cheap test is a loop: run the operation a few thousand times and assert the count returns to
where it started. That catches nearly all of this class in one test, and it is the test almost
nobody writes.
