---
name: capability-narrowing
description: >-
  A permission, limit or allowlist may be tightened by a lower layer and never widened, and the
  effective value must name the layer that set it. ACTIVATE before editing a permission file or
  adding a project override. Triggers on "allow this for the project", "add to the allowlist",
  "override the default". MUST NOT let a project layer grant what the deployment does not permit
  — a layer that can widen is not a ceiling.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The asymmetry

Settings are layered: a deployment default, then whatever this project needs. The rule that makes
layering safe is not obvious and is almost never enforced:

> **A lower layer may only restrict. It may never widen.**

Without it, "layered configuration" means every project can grant itself anything the deployment
tried to withhold — and in a service running many clients from one deployment, that is the difference
between misconfiguring one project and one project reaching another's hosts.

The checkable form: composing a new constraint with the existing one must produce something the
**current** value already satisfies. A composition that admits values the previous one rejected is a
widening and is refused at load, not at use.

## Three consequences worth stating

**`allow` is not a value a project layer may set.** It can say `forbidden`, or it can say nothing and
inherit. A project-level `allow` reads as permission and is really an attempt to overrule a ceiling,
so it is a load error with a message saying which of the other two to use.

**Every effective value names its source.** "Egress to `api.example.com` is permitted" is half an
answer; the useful one is "permitted by the deployment default, not narrowed by this project". When a
request arrives to open something up, the answer has to say which layer would have to change, and a
merged blob with no provenance cannot.

**The merged result has a fingerprint.** A canonical hash of the whole effective configuration, order
independent, recorded beside the run. Then "under what permissions was this done" is answerable later
without reconstructing the merge from memory — the same reason a run records its prompt version.

## Where this applies here

- **Tool grants on an agent.** The `tools:` list is a ceiling. A skill or a prompt cannot extend it,
  which is the property that makes it a boundary rather than a request.
- **The egress allowlist.** A project may need fewer hosts. It may never need one the deployment did
  not list — that request is a change to the deployment, made by a person.
- **Protected paths.** A project may protect more. Un-protecting something the harness protects is
  the case that has to be refused, because it is indistinguishable from an attacker's edit.
- **Any generated file with a project override.** If `project-bootstrap` narrows a default, the
  narrowing is recorded with its reason; if it appears to widen one, that is a bug in the generator.

## The test

Take the merged, effective configuration and ask: **is there any value here that the deployment layer
alone would have rejected?**

If yes, the layering is decorative — the lower layer is not narrowing a ceiling, it is replacing one.
Fix the mechanism rather than the value, because the next widening will not be reviewed either.
