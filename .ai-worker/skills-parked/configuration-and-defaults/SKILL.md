---
name: configuration-and-defaults
description: >-
  Where a setting comes from, which source wins, and why an unsafe default is a decision made for
  every deployment that never touched it. Covers precedence, validating configuration at startup,
  and values that must have no default at all. ACTIVATE when adding a setting or changing a
  default. Triggers on "add a config option", "environment variable", "the default is",
  "it works locally". MUST NOT default to the permissive value — a default is what runs where
  nobody decided, which is most places, and a safe default that must be relaxed deliberately is
  the only version that fails well.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## A default is a decision on behalf of everyone who did not read the documentation

Which is almost everyone. So the question for any default is not "what is convenient" but **"what
should happen where nobody decided"** — and the answer is the safe thing, every time.

Debug off. Verbose errors off. Authentication required. The permissive setting is the one you must
ask for, and asking for it leaves a record in a configuration file somebody can review.

The inverse produces the recurring incident: a service in production with a development default,
because it was deployed by copying an example and nobody knew there was a decision to make.

## Some values must have no default at all

A database URL, a signing key, an external endpoint. A default here is worse than an absent value:
the process starts, connects to the wrong thing, and behaves plausibly.

**Absent must fail at startup, loudly, naming the setting.** A missing credential discovered at
startup is a deploy that did not happen; discovered on the first request, it is an outage with a
confusing error.

## Validate everything at startup, not at first use

Read, parse, type-check and range-check the whole configuration before serving anything. A
misconfiguration that surfaces on the one code path that reads a setting is a bug that appears hours
after the deploy, in the feature nobody used yet.

This includes the shapes: a port that is not a number, a duration whose unit is ambiguous, a URL that
does not parse, an enum value not in the closed set. Each of these is a typo at 03:00, and each fails
better as a startup error than as behaviour.

## Precedence is written down or it is folklore

Command line over environment over file over default is the usual order, but it does not matter which
you choose — it matters that it is **stated** and that a running system can say **which source
supplied each effective value**.

"The timeout is 30" is half an answer during an incident. "The timeout is 30, from the environment,
overriding the file's 10" is the whole one, and without provenance somebody will spend the incident
editing a file that is not being read.

## Never log the values

Log the **keys** and their sources. A configuration dump at startup is a common and useful habit that
prints credentials into a log with a long retention, and the redaction is usually added after the
first time.

The corollary is the one from `redacted-view-writeback`: the redacted view is for display and is
never written back.
