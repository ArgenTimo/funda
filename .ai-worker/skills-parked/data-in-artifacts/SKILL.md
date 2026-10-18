---
name: data-in-artifacts
description: >-
  What may appear in a pull-request body, a ticket comment, a log line, a fixture or a screenshot
  — and the customer data and personal information that must not, separately from credentials.
  ACTIVATE before writing anything that leaves this repository. Triggers on "paste the output",
  "add a fixture", "in the PR description", "attach the log". MUST NOT copy real customer data
  into an artefact because it was convenient — a fixture outlives the debugging session.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Not the same problem as credentials

`secret-handling` covers values that grant access. This covers values that **describe a person or a
customer** — and the difference matters because a leaked credential is rotated in a minute, while a
customer's email address in a public pull-request body is permanent, un-rotatable, and somebody
else's to be angry about.

The two also leak by different routes. A credential leaks through configuration. Personal data leaks
through **convenience**: real output pasted into a report, a production row copied into a fixture, a
screenshot taken to explain a bug.

## Where it goes and why each is worse than it looks

**A pull-request body or a commit message.** Permanent, often public, indexed, and in the git history
even after an edit. Editing a PR description does not remove the earlier version from the timeline.

**A test fixture.** The longest-lived of all. A row copied from production to reproduce a bug outlives
the bug by years, gets copied into other fixtures, and is read by everyone who joins.

**A log line.** Shipped to a log service, retained by policy, searchable by more people than the
database is, and usually outside the systems that have a data-deletion process.

**A ticket comment.** Visible to everyone with tracker access, which is a wider set than repository
access in most organisations.

**A screenshot.** The one nobody redacts, because the sensitive part is in the corner of a window
somebody was not looking at.

## What to write instead

**Describe the shape, not the value.** "An order with two currencies and a null shipping address"
reproduces the bug; the customer's actual order does not reproduce it any better.

**Use an identifier that means nothing outside the system.** A row id, a run id, a ticket key. That
is enough to find the record, and it carries none of it.

**Invent fixtures.** A generated name and an `example.com` address are strictly better than real
data: they cannot leak anything and they are obviously fake to the next reader, who will otherwise
wonder whether they may use them.

**Reduce before you paste.** The one failing assertion rather than four hundred lines of output. That
is also a better report — the volume was never the useful part.

## Internal detail counts too

Not personal, still not for a public artefact: internal hostnames and paths, private ticket
references, staff names in an unrelated context, and a stack trace that maps out an internal
architecture. In a client's repository the same applies in the other direction — their internal
detail is not ours to reproduce in our records either.

## When real data is genuinely needed

Sometimes it is: a bug that only reproduces with a specific customer's data. Then it stays where it
already is — referenced by id, examined in place, and not copied into an artefact. The reference is
the thing that gets committed. If a value truly must be attached, that is a decision for a person who
knows the obligations, not a step taken to move a ticket along.
