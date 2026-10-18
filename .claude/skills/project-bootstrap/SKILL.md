---
name: project-bootstrap
description: Adapter skill — the ONLY skill that writes project facts, and the two files every other skill here reads instead of hardcoding a path, URL or command. Runs NON-INTERACTIVELY — what it cannot detect and the console did not supply becomes an onboarding question, never a guess and never a question mid-run. Triggers when the project profile is absent, in a session started with `AI_WORKER_MODE=bootstrap`, or on the phrase "bootstrap the project profile". MUST NOT activate when the profile exists and the input hash is unchanged (exit with one line), and MUST NOT activate mid-run in any other mode.
metadata:
  scope: project
  author: ai-worker
  adapted_from: spec-to-ship/workflow-bootstrap/project-bootstrap
user-invocable: true
disable-model-invocation: false
---


## The capabilities matrix is derived, not written

`capabilities.yml` says whether each skill is ready or degrades and why, and it is **not yours to
compose**. Each skill declares what it needs in its own frontmatter — `requires` naming a profile
field, `degrades_to` naming what happens without it — and `.ai-worker/tools/build-capabilities.py` turns that
into the matrix.

Your job is the resolution: for each declared `requires`, look it up in the profile you just wrote.
Resolved means the skill is `ready`; unresolved means it stays in its declared `degrades_to` state,
which is an expected outcome rather than a failure and belongs in the report as one.

This used to be a hand-kept list, and it drifted the way hand-kept lists do: fifty-one of
eighty-seven skills had no entry, every one added after the list was written. A skill with no entry
has no declared readiness — and to anything reading the file that is indistinguishable from a skill
that is not installed.

## Before writing the profile, check it

The profile is read by every other skill and hook, so a contradiction in it reaches everything — and
the expensive contradictions are not missing fields but combinations that are each valid and jointly
impossible: `local_gate: required` beside a profile naming no test command, a code host with no
repository, a tracker with no status map.

Each of those passes a field-by-field check and then costs a run, in the client's repository,
halfway through a ticket, as an error about a missing command rather than as a profile that was never
coherent.

So the generated profile is validated **before** it is written:

```
python3 .ai-worker/tools/check-profile.py <the-profile-you-are-about-to-write>.yml
```

A finding is not a reason to guess the missing value. It is a reason to leave the field `null` and
report what could not be resolved — which is the same rule as everywhere else here, arriving at the
moment it is most tempting to break.

## What changed from the source skill

The original asked a human, in one batched dialog, for anything it could not detect. Inside
ai-worker there is no human in the session: the run is unattended, and a question asked here
would block a pipeline instead of a person. Three consequences:

1. **Console values win over detection.** The orchestrator passes the project configuration
   (repository, default branch, tracker key, status map, policy, permissions) in
   `AI_WORKER_PROJECT_CONFIG`. Those are facts a human already confirmed; do not re-detect them.
2. **Undetectable stays `null`.** Never guess a command. A `null` toolchain entry marks the
   dependent skill `needs_toolchain`; the skill then degrades to its generic methodology. A
   guessed `gradlew testFuzz` is a defect, a `null` is correct.
3. **Unresolved values are emitted as onboarding questions**, written to
   `.ai-worker/onboarding-questions.yml`. The console shows them to the operator. They
   never become questions on a client ticket — a client should never be asked which test runner
   we failed to detect.

## Outputs

```
.ai-worker/project-profile.yml       detected facts + console-supplied values
.ai-worker/capabilities.yml          per-skill readiness
.ai-worker/protected-paths.txt       extra paths scope-guard.sh must refuse
.ai-worker/onboarding-questions.yml  what neither detection nor the console resolved
```

Templates for the first two live beside them as `*.template.yml`. Start from those; they carry
the field-by-field comments explaining what a `null` means.

It also **narrows** `.claude/settings.json`: the detected package manager, test runner, formatter
and type checker are added to `permissions.allow`, because a template cannot know whether this
project runs `pytest`, `npm test`, or `./gradlew test`, and guessing produces either a permission
prompt in the middle of every run or a command that does not exist.

It may add to `permissions.deny` and to `protected-paths.txt`. It must **never remove** a deny
entry — that is a decision a human makes in the console, recorded on the project.

The location is fixed and project-relative. Plugins are copied to a cache directory, so a plugin
can never be a stable home for project state. Never reference these via `../` or relative to the
plugin's own location.

## Idempotency

Hash the detection inputs — dependency manifests, lockfiles, CI config, test config, the console
config blob. If the hash matches the one recorded in the profile and both files exist, print
`profile is up to date` and stop. Re-running on an unchanged project must cost seconds and write
nothing.

## Detection

| Source | Extract |
|---|---|
| dependency manifests / lockfiles | languages, frameworks, package managers (a project may be polyglot — record a list) |
| CI config | platform, pipeline file, and the **exact** test command the gate runs |
| test config | test roots (plural — some projects run over more than one) |
| directory tree | source, tests, e2e, migrations |
| `git remote` | code host, and which credential pair applies |
| `CLAUDE.md`, `CONVENTIONS.md`, `docs/adr/` | rule sources for `decision-arbitration` — record the paths |

That last row is new and matters: `decision-arbitration` can only cite documents it knows about,
and a project with no rule sources will produce a high `undecidable` rate. Record what exists;
do not invent a convention document.

## Toolchain resolution

Per detected language, resolve `test`, `test_changed`, `coverage`, `property_testing`, `e2e`,
`sast`, `api_contract` from the support matrix the source skill carries. Known mappings ship for
Python, JavaScript/TypeScript and Java; other languages are detected and asked. **Any cell you
cannot resolve is `null`.**

## Capabilities

```yaml
skills:
  local-gate:        {status: ready}
  result-review:     {status: ready}
  ci-bootstrap:      {status: ready, note: "no pipeline detected"}
  pr-lifecycle:      {status: ready}
  diff-security-scan:{status: needs_toolchain, missing: "toolchain.python.sast"}
```

`ready`, `needs_toolchain`, `needs_credentials`. A skill that is not ready says so at the top of
its output rather than silently doing half its job.

## Non-destructive

Never modifies source code, CI config, `.env`, or another skill. Never commits — except in Funda,
where it commits on a branch (see "In Funda" below). The profile lives
in the workspace and is not part of the client's repository — a bootstrap run must leave
`git status` clean.

## In Funda

This repository has no console: the owner is the console. Run only in a session he started with
`AI_WORKER_MODE=bootstrap` (scope-guard refuses the profile otherwise). The profile is committed
and already carries the owner's `supplied` values — keep them; detection fills and corrects the
rest (after build step 1, check every `toolchain` command against the real `package.json`).
Settings are not narrowed by this skill here: `.claude/settings.json` ships already narrowed, and
it is protected in every mode.

Finish by regenerating the two derived files and checking the result, then commit them together.
Here, unlike the template, bootstrap does commit — on a branch `ai/bootstrap-<date>`, with a draft
pull request the owner merges — because the profile is part of the repository:

```bash
python3 -I .ai-worker/tools/check-profile.py
python3 -I .ai-worker/tools/build-capabilities.py
python3 -I .ai-worker/tools/manifest.py build
```

CI verifies the manifest, so a profile change without a rebuilt manifest fails the pull request.
