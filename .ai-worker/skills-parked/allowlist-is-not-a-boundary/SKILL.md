---
name: allowlist-is-not-a-boundary
description: >-
  A list of permitted commands, paths or hosts is hygiene against accidents, not a boundary
  against intent: one indirection defeats it. Saying so is what keeps a real boundary from going
  unbuilt because a list exists. ACTIVATE when adding an entry to such a list, or when a design
  rests on one. Triggers on "add it to the allowlist", "block that command",
  "the ignore file covers it". MUST NOT be cited as the mechanism enforcing an invariant — name
  the container, grant or protection rule that is, or state that there is none.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## What a list is worth

A command allowlist stops the obvious mistake. It does not stop anything that means to get past it,
because **every list of names is defeated by one indirection**:

- `sh -c '<anything>'`, `bash -c`, `python -c`, `xargs`, `env`, `nice`, `time`, `make`;
- a script whose name is on the list containing a command that is not;
- a shell redirection, a subshell, a backtick, a pipe into an interpreter;
- an ignore file bypassed by naming the file explicitly.

That is not a flaw in a particular list. It is what a list *is*: a comparison of strings against a
space of behaviours, and the two do not correspond.

## Two vendors, the same conclusion, written down

One shipped a repository-level ignore file, ran it for years, and deprecated it with a statement in
its own documentation: *it is not a security or access-control boundary — ignored files can still be
read via explicit mentions or shell commands.* Its implementation is a catalogue of how such a list
leaks: it fails open when the file is missing, it treats paths outside the workspace as out of scope
rather than as maximally dangerous, and it inspects only the first token of a command.

Another shipped a model-produced `requires_approval` flag and replaced it with host-side policy,
its own documentation admitting the classification was *"examples, not guarantees"*.

Both learned it at their own expense. The finding transfers for free.

## So do not remove the list

This is the part that gets misread. A list is genuinely useful:

- it stops the **accident** — the destructive command typed by mistake, which is the common case;
- it makes intent **legible** — reading the deny list tells you what the system is trying to prevent;
- it is **cheap**, and it catches the first attempt every time.

Keep it. What must not happen is a real boundary going unbuilt because the list looked like one.

## The question to ask of every entry

> **If this list did not exist, what would still stop the thing it names?**

If the answer is a container without the capability, a token without the scope, a database grant, a
branch-protection rule, a network namespace with no route — the list is hygiene on top of a boundary,
which is the right arrangement.

If the answer is "nothing", then the list *is* the mechanism, and the invariant it appears to enforce
is unenforced. Say so, in the document that claims the property, using the words that describe the
situation: this is a mitigation, not a boundary.

## Writing it down honestly

Where a list is the only thing standing somewhere, the file itself says so:

```
# This list stops accidents. It is not a boundary: `sh -c` defeats it in one step.
# The boundary for network egress is the proxy; there is no boundary for local
# command execution beyond the container's capabilities.
```

A guard that overstates its own strength is worse than an absent one, because it is *believed*. The
sentence costs nothing and is the difference between a reader who knows what they have and one who
thinks they are covered.
