---
name: structural-boundaries
description: >-
  Making a rule impossible to break rather than easy to notice — an import the module cannot
  reach, a grant that does not exist, a container without the capability — and binding a
  documented invariant to the string that enforces it. ACTIVATE when a rule is being written down.
  Triggers on "we should always", "make sure nobody", "add a rule that". MUST NOT accept a
  convention, a comment or a prompt line as the enforcement of an invariant: name the mechanism
  outside the model, or record that there is none.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The ladder

For any rule, these are the options, and they are not equally good. Take the highest one that fits.

| | Mechanism | Broken by |
|---|---|---|
| 1 | **it cannot be expressed** — the import does not exist, the type has no such constructor, the capability is absent from the container | nothing short of changing the mechanism |
| 2 | **a check that fails the build** — an import linter, an architecture test, a schema constraint, a database grant | deleting the check, visibly, in a diff |
| 3 | **a check that warns** | ignoring it, repeatedly and invisibly |
| 4 | **a document, a comment, a convention, a line in a prompt** | forgetting, or a new person, or a model on a Tuesday |

Most rules are written at level 4 because that is where writing is cheap. The cost arrives later and
lands on somebody else.

## The question that picks the level

> **If somebody who had never read the rule wrote the obvious wrong thing, what would happen?**

If the answer is "a reviewer might notice", the rule is at level 4 whatever the document says.

## Examples of moving up a level

- *"The verifier must not call a model."* → the verifier's package imports no model client, and a
  check parses its imports and fails the build on one. The rule is now a fact about the import graph.
- *"Never write to the parent directory."* → the process runs with that directory unmounted.
- *"Reports are read-only."* → the database role has `SELECT` and nothing else. A bug that tries to
  write gets an error from Postgres rather than a corrupted table.
- *"Do not push to the default branch."* → branch protection on the server. Not a hook, which runs
  on a machine the pusher controls.

Notice the pattern: in each case the enforcement moved **outward**, to something the code being
constrained does not own.

## Binding an invariant to the string that holds it

Level 2 has a failure of its own: the check exists, somebody edits the file it guards, and the
guarantee quietly stops matching what the document claims.

So a documented invariant names the **exact load-bearing text** that enforces it — a grant line, a
constraint name, a config key — and something asserts that the text is still there, verbatim. Then
deleting the enforcement breaks the build rather than nothing, and the document and the mechanism
cannot drift apart in silence.

This is cheap: a list of pairs, and a test that each string still appears where it should.

## When level 4 is where it has to stay

Sometimes there is no mechanism — a judgement about naming, a taste about structure. That is fine,
and then the honest thing is to **say so where the rule is written**:

```
This is a convention. Nothing enforces it; a reviewer is the only check.
```

A document that describes a convention in the same voice it uses for an enforced invariant has made
both unreadable. The reader cannot tell which promises are kept by the system and which by everyone
remembering — and the second kind is exactly what fails during an incident, at three in the morning,
under pressure.
