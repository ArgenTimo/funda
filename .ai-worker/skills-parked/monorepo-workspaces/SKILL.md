---
name: monorepo-workspaces
description: >-
  A repository holding several packages, where "run the tests" means different things per package
  and a change in one can break another. Covers the workspace layout, the affected set, and
  dependency direction. ACTIVATE when the repository has more than one package manifest. Triggers
  on "workspace", "monorepo", "packages/", "which tests do I run". MUST NOT report one
  package's suite as the repository's — a green package proves nothing about the consumers of what
  it changed.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Recognising one

More than one package manifest — several `package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml` —
usually under `packages/`, `apps/`, `libs/` or `services/`. A workspace field in the root manifest,
or a tool's config file, confirms it.

**Establish this before the first edit.** Almost every assumption about an unfamiliar repository
changes if it turns out to be a monorepo: where a file belongs, which command runs the tests, what a
version number means, and whether a change is local.

## The affected set is the whole difficulty

A change to a shared package affects every package that depends on it. Running only the changed
package's suite proves that package is internally consistent and says nothing about the consumers —
and consumers are where the breakage lands, because they are the ones with the assumptions.

So the question is never "did the tests pass". It is:

> **Which packages depend on what I changed, and did their tests run?**

Where the tooling can answer that — an affected-graph command, a task runner with a dependency graph
— use it and report which packages ran. Where it cannot, say so: "the tests for the changed package
passed; the six packages depending on it were not run" is honest, and it is what a reviewer needs.

## Dependency direction

The graph has a direction, and violating it is the change that compiles and is wrong: a shared
library importing an application, a domain package importing an adapter. Some repositories enforce
this and most do not.

If nothing enforces it, an import in the wrong direction passes every check and becomes precedent.
This is the same argument `change-routing` makes for directories, one level up.

## What differs per package, and catches people out

- **The test command**, the linter and their configuration. A root-level config may be overridden.
- **The language version**, and therefore the syntax that is allowed.
- **Whether a package is published.** A published one has an external contract and every change to
  its public surface is a compatibility question.
- **The lockfile.** Usually one at the root; adding a dependency in a package changes a file
  somewhere else, which is where a diff surprises a reviewer.

## Two hazards worth checking for

**A build that is really a cache.** Task runners cache aggressively, and a green run can be a
replayed result rather than an execution. Where a report claims a suite ran, it must be the run and
not the cache hit — the tooling usually says which.

**A version that means nothing locally.** Packages referring to each other by a workspace protocol
resolve to the local copy, so a version number in a manifest is not what a consumer outside the
repository gets. Do not read local resolution as evidence about a published artefact.
