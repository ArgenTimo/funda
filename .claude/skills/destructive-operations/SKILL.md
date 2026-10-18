---
name: destructive-operations
description: >-
  Which actions cannot be undone, what to capture before one, and why an undo you have not tested
  does not exist. ACTIVATE before any command that removes rather than changes. Triggers on
  "reset --hard", "delete", "drop", "force", "clean up". MUST NOT rely on an undo path nobody
  has run: a backup never restored is a belief, and the moment it is needed is the moment that is
  discovered.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The one question

> **If this turns out to be wrong, what gets it back — and has anybody run that?**

Three answers, and only the first is safe:

1. **A tested restore path.** Somebody has actually run it.
2. **An untested one.** A backup nobody has restored, a snapshot nobody has mounted, an export
   nobody has imported. This is a belief, and it is discovered to be one at the worst moment.
3. **Nothing.**

## The gradient, and where the cliff is

| | Recoverable by | |
|---|---|---|
| an uncommitted change | nothing | **the cliff** |
| an untracked file | nothing | **the cliff** |
| a commit on a branch | the reflog, for a while | recoverable |
| a merge | a revert | recoverable |
| a pushed branch | whoever else has it | usually |
| a deleted remote branch | somebody's local clone, if one exists | maybe |
| a deleted release, a closed PR | nothing we control | **outside** |

The cliff is higher than people expect. **Uncommitted work has never been an object**, so there is
nothing to recover from — not by you, not by the client, not by support. Everything below the cliff
is a bad afternoon; above it, the work is simply gone.

## Capture first, and it is one command

Before anything destructive, make the current state into an object:

```
git stash push --include-untracked -m "before <the thing>"
git add -A && git commit -m "wip: state before <the thing>"
```

Both are undoable, take a second, and move the situation from *above* the cliff to *below* it. A
confusing tree is not a reason to skip this; it is the reason to do it.

## Deleting a shared thing is a different category

A release users have installed, a pull request somebody is reviewing, an issue that is a record of a
decision. These are **not ours to remove**, and the harm is not only the loss:

- it is **visible** to people who did not ask, in their notifications, attributed to whoever's token
  was used;
- it is **not undoable by us** — a deleted release loses its tag and its download counts;
- and superseding is almost always available instead. A bad release is replaced by a better one; a
  superseded pull request gets a comment and is closed by a person.

## Narrow the blast radius

Prefer the smallest scope that solves the problem. `git checkout -- src/one.py` over
`git checkout -- .`; a filter over a wildcard; one row over a table. The wide form is not faster in
any way that matters, and it is the form that takes the file you had forgotten about.

## Say what was destroyed

A run that discarded something reports it: what, how much, and whether it was captured first. A
report that says "cleaned up the working tree" describes both a tidy-up and a disaster, and only the
person who lost an afternoon can tell which one happened.
