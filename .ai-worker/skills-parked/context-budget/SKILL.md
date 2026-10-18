---
name: context-budget
description: >-
  What is actually loaded into this session, what each piece costs per turn, and what is installed
  but never loads — answered from resolved state rather than from what was written. ACTIVATE when
  the harness feels crowded, when a skill that should have fired did not, and before adding
  another always-on file. Triggers on "context is full", "why did that skill not fire". MUST NOT
  report a skill as available because its directory exists: five ways leave one installed and
  unreachable.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Written state and resolved state are different questions

"What did we install" is answered by listing a directory. "What is loaded right now, and what does
it cost" is a different question, and it is the one that matters, because the gap between them is
silent in both directions: an instruction that is loaded and forgotten, and a skill that is
installed and never reachable.

## The five ways a skill is installed and never loads

Each is silent, and each has a different fix:

1. **No `SKILL.md`** — the directory exists and holds notes, or the file was renamed.
2. **Nested inside another skill** — a discovery pass that does not recurse finds the outer one only.
3. **A duplicate name** — two directories resolve to the same identity and one wins, quietly. This
   is the worst of the five, because the losing skill can be the one somebody just edited.
4. **Listed in settings, absent on disk** — configured and not installed reads, from the outside,
   exactly like not configured.
5. **Present and disabled** — reachable but switched off, which is a *different* message from "not
   found", and an agent told the difference stops instead of inventing a substitute.

Report which of the five applies. "That skill is unavailable" makes a reader check all five.

## The budget

Three levels, and the middle one is where an unattended run overspends:

| Level | When it is paid | Rough cost | What it holds |
|---|---|---|---|
| metadata | every turn, always | ~100 tokens per skill | `name` and `description` |
| instructions | when the skill fires | should stay under ~5k tokens | the `SKILL.md` body |
| resources | when read explicitly | effectively unbounded | files the body points at, and scripts |

The metadata level is the one to watch because it is multiplied by the number of skills and paid on
every turn whether or not anything fires. Thirty-six descriptions at a hundred tokens is a fixed
cost on every request in every run.

**A script is cheaper than instructions.** A five-hundred-line validation script costs nothing in
context and returns "passed" or a specific error; the same logic written as instructions is paid on
every turn that loads the skill and executed by a model that may do it differently each time. When a
skill's body starts describing a procedure exactly, that is the signal to move it into a script the
body names — which is the same "move determinism out of the model" rule, arriving from the cost side.

## Before adding another always-on instruction file

Ask what it displaces. An instruction that is always loaded is paid on every turn of every run, and
the honest comparison is not "is this useful" but "is this more useful, per turn, than the tokens it
takes from the ticket". Most instructions that fail that test should be a skill with a trigger, or a
script, or a check.

A vendor that shipped conditional rule scoping to solve exactly this ended up with fourteen hundred
lines of always-on rules in its own repository, because deciding a scope is work and being wrong
about it is invisible. Compute the scope, or accept the cost knowingly — do not plan on filling it
in later.
