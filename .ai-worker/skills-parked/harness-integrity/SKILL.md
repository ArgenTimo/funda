---
name: harness-integrity
description: >-
  Is the harness in this repository still the one that was installed, and if a file we own
  changed, whose change was it. Classifies each governed file as managed, modified, extra or
  missing against the install manifest. ACTIVATE at the start of a run, and before trusting a
  green gate in an unfamiliar checkout. Triggers on "is the harness intact",
  "who changed the hooks", "reinstall the harness". MUST NOT overwrite a modified file silently
  — the modification is a signal about the client's intent.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The question

`session-start.sh` asks whether the registered hooks exist and can run. This asks the next one:
**are they the files we installed?**

They can differ for four reasons, and the reasons want opposite responses:

| State | What it means | What it permits |
|---|---|---|
| `managed` | digest matches the manifest | trust it; upgrade may replace it |
| `modified` | ours, changed since install | **stop and report.** Never silently replaced |
| `extra` | a governed-looking file we did not install | treat as untrusted repository content |
| `missing` | in the manifest, absent on disk | the guard it provided is not running |

## Why `modified` is the state that matters

A client edited one of our hooks. That is information: either the hook was wrong for their
repository, or somebody needed it out of the way. Overwriting it on the next install answers neither
question, deletes the evidence, and produces a client whose harness keeps reverting — which is how
an installed harness gets deleted wholesale.

So a modified file is **reported, with its diff, and left alone**. The upgrade proceeds around it
and the report says which files it did not touch and why. That is more useful than a clean install,
because it names exactly where the generated harness did not fit.

## Why `missing` is not merely `managed` minus a file

A hook in the manifest and not on disk means a guard that was supposed to run did not. Every gate
that passed since is a gate that passed **without that check**, and reporting the run as verified
would be a claim nobody can support. A missing guard invalidates the assurance of the runs after it,
not just the file listing.

## Where the answer comes from

`.ai-worker/install-manifest.yml`, written when the harness was built and shipped inside it:
template revision, and a content digest per file we own. `.ai-worker/tools/manifest.py verify <tree>` is the
mechanism, and `session-start.sh` runs the same comparison at the start of a run. Recomputing digests and comparing is the whole mechanism — cheap, exact, and
unable to disagree with itself, which is why it beats reading modification times or trusting that
nothing touched the directory.

If there is no manifest, **say so**. An unmanifested harness is not an intact one; it is one whose
integrity is unknown, and those are different words on purpose.

## What this does not tell you

That the harness is *correct* — only that it is unchanged. A hook that always exits 0 has a stable
digest. Integrity and correctness are different properties with different checks, and conflating
them produces the most confident kind of wrong answer: everything matched, therefore everything
works.
