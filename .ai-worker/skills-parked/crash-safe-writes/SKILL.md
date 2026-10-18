---
name: crash-safe-writes
description: >-
  Writing a file or a record so a crash mid-write leaves the old state or the new one, never a
  half of each — atomic replace, ordering, and a reader that survives a truncated tail. ACTIVATE
  when writing a file something else reads, appending to a journal, or reading back what a
  previous run wrote. Triggers on "write the file", "append to the log",
  "resume from where it stopped". MUST NOT write in place over a file another process may read,
  and MUST NOT assume the last record of an append-only file is complete.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why this is not paranoia

A process does not stop only when it crashes. It is killed by a timeout, an out-of-memory killer, a
container being rescheduled, a machine losing power, a deploy. In an unattended system that runs for
hours, an interruption at an arbitrary point is not an edge case — it is a **weekly** event, and the
only question is whether the state it leaves is readable.

## Replacing a file: write elsewhere, then rename

```
write to <name>.tmp in the same directory   →   fsync it   →   rename over <name>
```

Three details, each of which is the whole thing if you get it wrong:

- **The same directory**, because a rename is atomic only within one filesystem. Across a mount it
  becomes copy-then-delete, which has a window.
- **Fsync before the rename**, or a crash can leave the rename durable and the contents not — a file
  that is present, correctly named, and empty.
- **Never write in place.** A reader opening the file during the write sees a prefix, and a prefix of
  a JSON document is a parse error, while a prefix of a config file is a *valid config with half the
  settings*. The second is worse, because it works.

## Appending: the last record is the one that is torn

An append-only journal is the right shape for a record that must survive a crash, and it has one
failure by construction: **the interrupted write is at the end**, and the end is where a resume path
starts reading.

So the reader is written for it:

- one record per line, so a torn tail is a partial final line rather than a corrupt file;
- a record is valid only if it parses **completely** — a half-written line is discarded, not repaired;
- discarding the tail is **normal and reported**, not an error. A run resuming from a journal whose
  last line was cut is exactly the case the journal exists for.

A reader that raises on a torn tail turns a recoverable crash into a manual repair.

## Ordering: the payload before the reference to it

If a record points at a file — an artefact, a report, an attachment — the file is written and flushed
**before** the record naming it. The other order leaves a dangling reference on every crash between
the two, and a resume that follows it finds nothing.

The general form: **write what can be re-derived first, and the pointer that makes it findable
last.** Then the worst outcome is an orphan, which is garbage, rather than a reference to nothing,
which is a failure.

## What must not be used as durability

- **A modification time.** It changes when nothing did and does not change when something did.
- **A file's existence.** Created and empty is a state, and it means "a crash happened here".
- **An in-process buffer.** Whatever has not reached the filesystem does not exist, and a `close()`
  that was never reached flushed nothing.

## Testing it

Not "does it write the file". **Kill the process mid-write and assert the reader still works** — a
truncated tail, a `.tmp` left behind, a file present and empty. A resume path with no such test has
no established behaviour, and it will first be exercised during the incident it was written for.
