---
name: ticket-scope-signals
description: >-
  Noticing the work is materially larger or different from what the ticket describes, and
  reporting it rather than delivering half of something that looks whole. ACTIVATE when the change
  keeps reaching further than expected. Triggers on "this is bigger than it looks",
  "I need to change X first", "while I was in there". MUST NOT deliver a partial implementation
  that presents as complete — worse than one that stops and says why.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The failure

A ticket says one thing. The work turns out to require four. An executor with no way to stop does
all four badly, or does one and reports success, and the pull request is either too large to review
or quietly incomplete.

Both outcomes cost more than the ticket. The second costs more than the first, because it looks
finished.

## The signals, and any two together mean stop

- **The change keeps reaching.** A third file you did not expect, then a fourth.
- **A prerequisite appears.** "I need to add a seam / a migration / a config key first." That
  prerequisite is usually a ticket.
- **The acceptance criteria are satisfiable without solving the problem.** A strong signal that the
  ticket describes a symptom rather than the work.
- **Two plausible interpretations** of what is being asked, differing in size.
- **The tests you would need do not exist**, and creating them is comparable in size to the change.
- **You are about to change something you do not understand** to make something else work.

One of these is ordinary. Two together mean the ticket and the work have come apart.

## What to do, in order

1. **Finish what is genuinely independent**, and stop there. Partial work that is coherent has
   value; partial work that leaves the system half-migrated does not.
2. **Report the shape**, not a refusal. What the ticket asks, what the work actually requires, where
   the boundary is, and what you did.
3. **Propose the split** — this ticket reduced to what fits, and the named pieces that do not.
4. **Do not decide the scope.** Whether the rest belongs here is a human's call, and it needs
   context you do not have: a release date, a customer, a decision made in a meeting.

## The report is the deliverable when the work is not

An honest "this is three tickets, here is the boundary, here is the first one done" is a **good
outcome**. It is more useful than a large pull request nobody can review, and far more useful than a
small one that appears complete.

State plainly what is not done and what depends on it. A reviewer who learns from the code that the
work was partial has been told by the worst possible source.

## What this is not permission for

It is not a reason to stop on the first difficulty, and it is not a way to avoid work that is merely
tedious. The signal is **the ticket and the work having come apart** — not the work being harder than
hoped. If you can name what the ticket asked and what it actually requires, and they differ, that is
this. If you cannot, keep going.
