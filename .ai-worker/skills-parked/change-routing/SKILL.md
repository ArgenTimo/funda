---
name: change-routing
description: >-
  Given a concern, which directory of this repository owns it — and whether the diff stayed there.
  Reads the routing table `project-bootstrap` derived from the module layout and the dependency
  direction. ACTIVATE before the first edit of a ticket, and before opening the pull request.
  Triggers on "where does this go", "which module", "where should I put". MUST NOT invent a
  location when the table has no row: a change in the wrong layer passes every test and fails
  review.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The failure this exists for

An executor in an unfamiliar repository puts the change in the wrong layer. It compiles, the tests
pass, the acceptance criteria are met, and a human rejects it — because the code is correct and in
a place the team will have to move. Nothing before review can see this: a linter checks the file,
not whether the file should exist.

It is the most expensive kind of correct work, and it is entirely preventable, because the answer
is derivable from the repository before the first edit.

## The routing table

`project-bootstrap` writes `.ai-worker/change-routing.yml`: concern → owning directory,
derived from the module layout and the dependency graph, never from a name.

```yaml
routes:
  - concern: "external system client, SDK wrapper, retry and timeout policy"
    owns: "src/adapters/"
    depends_on: ["src/domain/"]
  - concern: "HTTP handler, request validation, serialisation"
    owns: "src/api/"
  - concern: "business rule with no IO"
    owns: "src/domain/"
    depends_on: []          # the layer that may import nothing is the one worth stating
unrouted: ["background jobs — no directory could be attributed"]
```

`unrouted` is not a defect in the table. It is the honest half: a concern with no clear owner in
this repository is a **decision**, and inventing a directory for it is the failure this skill
prevents.

## How to use it

**Before the first edit.** Read the row for the concern the ticket names. If the ticket touches two
concerns, it touches two directories, and that is worth knowing before anything is written rather
than during review.

**Before the pull request.** Compare the diff's directories against the routes for the concerns you
touched. A file outside them is one of three things, and they are not the same:

1. a legitimately related change — say so in the pull-request body, naming why;
2. a change in the wrong layer — move it now, while it is one file and not three;
3. a concern the table does not route — which is a row worth adding, and evidence the layout is not
   as clean as the table implies.

## What to do when there is no row

**Do not guess.** Return an arbitration point with the options you can see, or ask. The decision
order that applies is the ordinary one: an explicit rule in the project's documentation decides; an
established pattern in the code decides next; and under genuine uncertainty the smaller, more
reversible placement wins.

A guess here is unusually expensive because it is invisible. A wrong function name is caught by the
next reader; a wrong directory becomes the precedent the next ticket follows.

## Dependency direction is part of the answer

A route with `depends_on` states which layers the owning directory may import from. Putting a file
in the right directory and having it import upward is the same defect in a different shape — the
layout is intact and the direction is not, and the next change that follows the precedent makes it
structural.

Where the project's own tooling enforces direction (an import linter, an architecture test), that
tool decides and this table describes it. Where nothing enforces it, say so in the report rather
than implying the diff was checked.
