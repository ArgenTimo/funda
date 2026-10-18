---
name: actionable-errors
description: >-
  What an error must carry to be acted on — which operation, on what, why it failed, and what to
  do — as against a message naming only the exception. Covers wrapping without hiding, and the
  identifiers that make an error findable. ACTIVATE when writing an error path. Triggers on
  "raise", "throw", "error message", "it just says failed". MUST NOT interpolate a credential
  or a full payload into an error: errors are logged, reported and pasted into tickets, which is
  three copies.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The test

> **Somebody reads this message at three in the morning, knows nothing about this code, and has to
> decide what to do next.**

`ValueError: invalid literal for int() with base 10: ''` fails it. So does `Request failed`, and so
does `Error: undefined`.

## Four things, and the fourth is usually missing

**What was being attempted.** Not the function name — the operation, in the domain's words:
"parsing the story-point field of ticket ABC-123".

**What input.** The identifier, never the value: the ticket key, the file path, the record id, the
host. Enough to find it; not enough to leak it.

**Why it failed.** The underlying cause, preserved rather than replaced. A wrapper that catches an
exception and raises its own with a nicer message has thrown away the only thing that said what
actually happened.

**What to do.** The part almost every message omits, and the part that decides whether the reader
acts or escalates. "Set `tracker.story_point_field` in the profile, or leave estimation to a human."

## Wrap, do not replace

Preserve the cause — `raise … from err`, an inner exception, a wrapped error. A stack trace that
stops at your wrapper is a stack trace that describes your code and not the failure.

And wrap once. An exception re-wrapped at every layer produces a message that is five sentences of
context around one fact, and the fact is at the bottom.

## Identifiers, so the error can be joined to everything else

A run id, a request id, a correlation id. Without one, an error in a log is an isolated event; with
one, it is a point in a story that includes the request that caused it and the effects that followed.

This matters most where errors are aggregated. "Failed to update the ticket" appearing four thousand
times is one bug or four thousand, and only an identifier distinguishes them.

## Never in the text

A credential, a token, an `Authorization` header, a connection string with a password, a full
request or response body. Errors are **logged, reported, and pasted into tickets** — three copies,
each outliving the incident and each readable by more people than the process was.

The frequent leak is the one nobody writes deliberately: an HTTP client whose default error string
includes the request, headers included. Where that is the case, the wrapping is the fix — construct
the message from the status and the URL's path, and never from the exception's own repr.

## Distinguish what the caller can act on

Three shapes want three responses, and merging them means every caller retries everything or nothing:

- **the input was wrong** — retrying is pointless, fix the input;
- **something is temporarily unavailable** — retrying is the right move, with a bound;
- **something is broken here** — retrying makes it worse, and a person is needed.

Where an error type cannot express which, the message must, because the reader's next action depends
entirely on it.
