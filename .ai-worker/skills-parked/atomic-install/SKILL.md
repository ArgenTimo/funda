---
name: atomic-install
description: >-
  Installing or upgrading a set of files so the result is never half-old and half-new — a manifest
  of what is owned, a staged swap, and a rollback that is the same operation reversed. ACTIVATE
  when writing anything that installs or regenerates files somebody else's repository uses.
  Triggers on "install the template", "upgrade the harness", "regenerate the config". MUST NOT
  write files one at a time into their final locations: an interrupted install leaves a state
  nobody designed.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why a partial install is worse than a failed one

An install that writes twenty files and dies after twelve leaves a state **no version ever had**:
eight files describing one contract and twelve describing another, with a checker that validates
neither. The next run does not report an incomplete install, because nothing recorded that an
install was in progress. It reports whatever those twenty-eight combinations happen to produce.

A failed install that changed nothing is an inconvenience. A partial one is a repository in a state
nobody has ever tested.

## Three properties, in order

**1. Own what you install, explicitly.** A manifest listing every file this install is responsible
for, with a content digest each, and the version it came from. Without it there is no answer to "is
this file ours", and therefore no safe upgrade and no clean removal — only a directory that
accumulates.

**2. Stage, then swap.** Write the whole new set beside the old, verify it is complete, and then move
it into place in as few operations as possible — ideally one rename of a directory. The window where
the state is mixed shrinks from the length of the install to the length of a rename.

**3. Rollback is the same operation.** Keep the previous version until the new one is verified, then
the undo is a swap back rather than a re-install from a network that may not be reachable when it is
needed.

## Three states an upgrade has to distinguish

Comparing digests against the manifest gives four answers, and treating them alike is the mistake:

| | Meaning | Response |
|---|---|---|
| `managed` | matches the manifest | replace freely |
| `modified` | ours, and changed since install | **stop and report.** Never silently overwrite |
| `extra` | looks like ours, is not in the manifest | leave it, name it |
| `missing` | in the manifest, absent | the guarantee it provided has not been holding |

**`modified` is the one that matters.** A client edited one of our files, which is information:
either it was wrong for their repository, or somebody needed it out of the way. Overwriting answers
neither question and produces a harness that keeps reverting — which is how a whole installation gets
deleted rather than fixed. Report it with the diff, proceed around it, and say in the report which
files were left alone and why.

## Idempotence, and how to test it

Running the install twice must produce the same state as running it once, and the second run should
report **no changes** rather than rewriting everything. A second run that reports twenty changed
files cannot be distinguished from a real upgrade by anyone reading the log.

Two tests earn their place here:

- run it twice and assert the second is a no-op;
- **kill it mid-install and run it again** — the recovery path is the whole reason for staging, and
  it is the path that has never been exercised by the time it is needed.

## What an install must never do during the install

Run the code it is installing. Execute a hook it just wrote. Fetch something not pinned. Each of
those makes the installed artefact's own behaviour a precondition of installing it correctly, and
when it is wrong, the thing you would use to fix it is the thing that is broken.
