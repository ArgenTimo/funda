# The subagents installed with this harness

Ten definitions, and they are two different kinds of thing. Confusing them is how a pipeline grows
without anybody deciding it should.

## The three that mirror a stage of the run

`docs/20-agents.md` fixes what a run goes through: an Executor that builds, an Arbiter that decides
what the documentation says, a Reviewer that judges whether a human should see it, and a
deterministic Sentinel that checks the claims. These three mirror the first three so that a session
working by hand in this repository follows the same separation the service does.

| Agent | Question it answers | Can it stop work |
|---|---|---|
| `implementer` | how do I build this | no — it produces, others judge |
| `arbiter` | which option does the documentation choose | yes, by refusing to decide |
| `reviewer` | is this good enough for a human to see | yes, for a bounded number of rounds |

**The set is closed.** A fourth mirror is a change to the pipeline and needs a specification change,
not a file.

## The seven that occupy no stage

These are roles a session delegates to *inside* a stage that already exists. None of them gates
anything, none produces a verdict, and nothing waits on their output — which is exactly what makes
adding them not a pipeline change.

| Agent | What it is for | Tools |
|---|---|---|
| `explorer` | reconnaissance in an unfamiliar repository: where things live, what convention is in use. Returns paths and quoted lines, never conclusions | read-only |
| `test-author` | tests written from the acceptance criteria and the interface, deliberately before reading the implementation | writes test files |
| `dependency-auditor` | what a proposed dependency costs and what it pulls in | read-only, and never installs |
| `incident-responder` | what is actually broken in production, before anything is changed. Hands over a reproduction and a suspect, never a fix | read-only |
| `spec-archaeologist` | what this project already decided about a question, and whether the decision is still in force | read-only |
| `boundary-auditor` | what actually enforces a claimed property, ranked by how hard it is to break — or that nothing does | read-only |
| `owner-proxy` | **Funda.** Walks the running app on a phone-sized screen in Spanish, English and a right-to-left locale, light and dark, empty and full, and reports what a person would notice per visible criterion. The owner delegated the code and judges the product by holding a phone; this is the review that matches how he judges it | read-only on code; writes screenshots under `test-results/` |

Each says so in its own file, and a test enforces that it does: an agent that quietly acquires a
verdict has changed the pipeline without changing the document that defines it.

## What every agent here has in common

**`tools:` is the mechanism.** Read-only means the tool list has no `Write` and no `Edit`, not that
the description says read-only. And **no agent has `Task`**, so none can spawn another: recursion
would have no bound on depth or cost, and nobody is watching.

The one boundary a tool list cannot express is where writes may land. That is `hooks/scope-guard.sh`,
because `Bash` can redirect to a file and no allowlist of tool names prevents it.

## In Funda, "ticket" means a step

The agents were written for a pipeline driven by tracker tickets. Here a ticket is a numbered step
of `docs/07-build-plan.md` or a row of `docs/10-backlog.md`, its acceptance criteria are written
there, and "the human reviewer" is the owner reading the draft pull request. The rest of each
agent's contract holds unchanged. See `CLAUDE.md`, section "Working in this repository".

References in these files to `docs/20-agents.md`, `design/06-agent-runtime.md` and
`.claude/agents/spec-reviewer.md` point into the ai-worker repository the template came from. They
explain why each agent is shaped as it is; they are not part of this repository.
