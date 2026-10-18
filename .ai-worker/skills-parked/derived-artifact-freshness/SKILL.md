---
name: derived-artifact-freshness
description: >-
  Anything generated from a source — a client from a schema, a migration from a model, a lockfile,
  a snapshot — is bound to the revision it came from, and a stale one is a defect no test finds.
  ACTIVATE when editing a source something else is generated from. Triggers on "regenerate",
  "update the schema", "the generated client". MUST NOT accept a passing suite as evidence a
  derived artifact is current: the suite runs against the artifact, so a stale one is exactly as
  green as a fresh one.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why this fails silently

A derived artifact is generated once and committed. The source changes. Nothing regenerates it.

The suite stays green — it exercises the artifact, and the artifact is internally consistent; it is
just consistent with an older source. Type checking passes for the same reason. The failure surfaces
at runtime, in the one path the stale artifact got wrong, usually in someone else's environment.

This is not an unusual case. It is the **normal** outcome of changing a source in a repository where
regeneration is a step somebody has to remember.

## Bind the artifact to the revision it came from

The artifact records the identity of its input: a content hash of the source files, or the commit
they were at. Then "is this current" is a comparison rather than a memory, and a check can answer it
in a second:

```
recorded source digest  ==  digest of the source now?
```

A content hash, not a timestamp. Timestamps change when nothing did — a checkout, a copy, a
formatter — and a check that cries wolf gets removed. A hash changes exactly when the input did.

## The check belongs in the gate, not in a habit

Regeneration is a step people forget, which is the whole problem, so the reminder must not also be a
step people forget. The check runs where the tests run:

- **Compare digests** and fail if they differ. Cheap and exact.
- **Or regenerate into a temporary location and diff.** Slower, catches a generator whose *output*
  changed for the same input — a generator upgrade — which the digest alone does not.

The second form catches a whole extra class, and it is worth it wherever the generator is a
dependency that upgrades on its own.

## In review

A diff that changes a source and contains no change to its derived artifact is one of three things,
and the pull-request body should say which:

1. the artifact does not depend on the changed part — plausible, and worth one sentence;
2. it was regenerated and produced no diff — fine, and the check proves it;
3. **it was not regenerated** — which is the defect, and it is invisible in the diff, because the
   absence of a file is not a line anyone reads.

## Where it applies in an unfamiliar repository

Look for: API clients generated from a schema, ORM migrations against a model, lockfiles against a
manifest, protobuf or GraphQL stubs, snapshot tests, i18n catalogues extracted from source, compiled
CSS or bundled assets committed to the tree, and documentation generated from code.

`project-bootstrap` records the pairs it can detect in the profile. A pair it did not detect is
unbound and silent — worth naming in the report as an unchecked property rather than assumed absent.
