---
name: recorded-fixtures
description: >-
  Testing against a recorded interaction with a real external system — how a recording is made,
  what is stripped before it is committed, and the rule that a missing recording fails. ACTIVATE
  when a test needs a real system's responses, and when a recording is refreshed. Triggers on
  "record the response", "cassette", "golden file", "the API changed". MUST NOT let a test
  fall back to a live call when a recording is missing — a suite that sometimes reaches the
  network depends on the day.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why record at all

A handwritten fake encodes what somebody **believed** the external system does. It stays green when
the belief is wrong, and it stays green forever after the system changes — which is the failure mode
of every mock that has ever been trusted.

A recording encodes what the system **actually sent**, once, verifiably. That is a different kind of
artefact, and the difference shows up on the day the provider changes a field.

## Three modes, and the third is the trap

| Mode | What it does | When |
|---|---|---|
| `replay` | recording only; a missing one is an **error** | the default, always, in CI |
| `record` | make the call, save it | explicitly, by a person, with real credentials |
| `refresh` | re-record what exists and show the diff | when the provider changed |

There is no fourth mode where a missing recording falls through to a live call. That mode is what
makes a suite pass on the machine that has credentials and fail elsewhere, and it is how a test that
never had a recording goes years without anyone noticing.

**`refresh` shows a diff**, and that diff is the most valuable output here — it is the provider's
change, made visible, before it is a production incident.

## What is stripped before it is committed

A recording is a real interaction, so it contains real values. All of these come out:

- **Authorization headers, cookies, API keys, tokens** — including in URLs, where a query parameter
  carries the credential and reads like part of the path.
- **Personal data in bodies** — names, emails, addresses. A recording is a permanent copy in a
  repository many people can read.
- **Anything the response echoes back**: an error body quoting the request, a debug field repeating a
  header.

Do this **at record time, by a filter in the recorder** — not by review afterwards. A redaction that
depends on somebody reading a hundred-kilobyte JSON file before committing it is a redaction that
has already failed; and once committed, removing it means rewriting history.

The safe default is a scrubber that removes **any header on a deny list and any value that matches a
configured secret**, then a scan of the recording before it is staged. Two mechanisms because the
first misses the value that appears where nobody expected it.

## Non-determinism in a recording

Timestamps, request ids, nonces, and anything with today's date make a recording match nothing on the
second run. Either normalise them at record time, or match on the parts that identify the request —
method, path, and the body fields that matter — rather than on byte equality.

Matching on everything is brittle in the way that gets a whole recording layer abandoned after the
third false failure.

## Keeping recordings honest

A recording is a claim that the provider behaves this way. It ages, and nothing tells you when.

- **Record the date and the provider version** with each one.
- **Refresh on a schedule**, not only when something breaks, so a drift is found by a diff rather
  than by an incident.
- **A recording nothing uses is deleted.** An orphaned cassette is read as coverage, and it is the
  most convincing kind of stale artefact because it looks like evidence.
