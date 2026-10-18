---
name: feature-flag-discipline
description: >-
  A flag is a branch that outlives the reason it was added, and each one doubles the states the
  system can be in. Covers when a flag earns its place, the default that must be the safe one, and
  removing it as part of the work. ACTIVATE when adding a flag or a configuration switch. Triggers
  on "behind a flag", "feature toggle", "roll it out gradually". MUST NOT add a flag with no
  removal condition — a permanent fork nobody is allowed to delete.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The arithmetic

Each independent flag doubles the number of configurations the system can be in. Ten flags is a
thousand and twenty-four, and the test suite exercises one of them — usually all-on or all-off,
which is the configuration no user has.

The bugs live in the combinations. A report that reproduces for one customer and nobody else is
almost always a combination nobody has run, and it is un-debuggable until somebody establishes which
flags that customer has.

## What earns a flag

- **A gradual rollout** of a risky change, with a plan to finish.
- **A kill switch** for something that can fail in production and must be turned off faster than a
  deploy.
- **A genuine per-customer difference** in what the product does.

## What does not

- **Uncertainty about a decision.** A flag is not a way to avoid choosing; it is a way to ship both
  choices and defer the argument forever.
- **An unfinished feature.** That is a branch, or code that is not called yet.
- **Fear.** "Behind a flag just in case" produces a switch nobody ever flips and a branch nobody ever
  deletes, because deleting it requires knowing it was never used, and nothing recorded that.

## Three things every flag carries

**A default that is the safe one.** Not the new behaviour. A flag whose absence means "the new thing"
fails open on a config that failed to load, which is the moment you least want new behaviour.

**An owner and a removal condition**, written where the flag is defined. Not a date alone — a
condition: *"remove once the migration has run for all projects"*, *"remove after one week at 100%"*.
A condition can be checked; a date is either ignored or renewed.

**A record of who is on which side.** A flag whose current state per customer cannot be listed is a
flag that cannot be reasoned about during an incident, and the first question in that incident will
be exactly that.

## Removing it is part of the work

The flag is done when it is **gone**, not when it is at 100%. Removal is the step that gets dropped,
and each one left behind is a permanent branch — two code paths, one of which is no longer tested by
anyone's real usage and both of which every future change must be correct in.

The concrete practice: the ticket that adds a flag names the ticket that removes it. Not "we should
clean this up" in a comment.

## In an unfamiliar repository

Two things are worth knowing before touching the flagged code, and both are quick:

- **Find every flag and its current state.** Reading code that branches on a flag whose real value
  you do not know means reading two programs and knowing neither is the one running.
- **Find the flags that are permanently on.** Those are decisions that were made and never recorded.
  Removing one is usually a small, safe change that deletes an entire dead branch — and it is the
  kind of cleanup a reviewer welcomes, unlike most.
