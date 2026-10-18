---
name: funda-workflow
description: >-
  How a piece of Funda work runs from "next step" to a draft pull request the owner can merge —
  intake, branch, plan, build, gates, review, product walk, report. The owner is an engineer who
  writes no code here and has delegated technical choices. ACTIVATE at the start of any task that will change files. Triggers on
  "next step", "build step", "continue", "start step". MUST NOT merge, un-draft, or start the next
  step before the owner has merged the previous one.
metadata:
  scope: project
  author: funda
user-invocable: true
disable-model-invocation: false
---

## Where work comes from

There is no tracker. A task is one of two things, and the profile names both (`supplied.work_source`):

| Source | What counts as the "ticket" | Acceptance criteria |
|---|---|---|
| `docs/07-build-plan.md` | one numbered step | the step's text plus the matching rows of "Acceptance criteria for v0.1" |
| `docs/10-backlog.md` | one request the owner made in chat, recorded there first in English | written into the backlog row before work starts, and confirmed by the owner |

A request in chat that is not in the plan goes into the backlog first — one row, in English, with
criteria — so that the reviewer has something to check the diff against. Small fixes the owner
asks for during a step's review belong to that step and need no row.

## The loop

```
0 orient      → 1 intake → 2 branch → 3 plan → 4 build → 5 gates → 6 review + walk → 7 PR → 8 report
                                              ↑______________ fix blocking findings (≤ 2 rounds) ___|
```

**0. Orient.** Read the last rows of `docs/progress-log.md` and the step. On a new machine, or when a
guard seems silent, run `bash .ai-worker/tools/check-harness.sh` first and report its failures.
If the previous step's pull request is not merged yet (`gh pr list --state open`), stop and say so:
steps build on each other, and stacking unmerged branches turns one review into three.

**1. Intake** — the method is `.ai-worker/skills-parked/ticket-intake/SKILL.md` (read it). The
owner-specific rules on top:
- Ask the owner **product** questions (what a listener sees, what a bar owner can do) and
  decisions with **cost or lock-in** (a paid service, a vendor, something hard to undo). He has
  delegated ordinary technical choices ("take whatever is most convenient for Claude"): those go
  to the docs, then to the `arbiter` agent, and are reported as decisions, not asked as questions.
- At most three questions per round, each with options and what changes depending on the answer,
  in the owner's language (`supplied.owner.report_language`).
- Everything else is a written assumption.

**2. Branch.** One branch per step in the main checkout (`user_overrides.delivery.worktrees: false`):

```bash
git fetch origin
git switch -c ai/step-02-schema-and-access origin/main     # ai/backlog-<n>-<slug> for a backlog row
```

Never commit on `main`. If there is no remote yet, stop: creating the GitHub repository is step 0
and it is the owner's (see README.md).

**3. Plan** — the method is `.ai-worker/skills-parked/ticket-plan/SKILL.md`. Map every acceptance
criterion to a test before writing code. More than ~10 files means the step should be split:
propose the split to the owner instead of building it.

**4. Build** — `.ai-worker/skills-parked/implementation-loop/SKILL.md` for the discipline. Funda
specifics: read `funda-invariants` before the first edit; the domain skills (`supabase-access`,
`anonymous-public-actions`, `money-and-status-machines`, `i18n-and-rtl`, `mobile-first-public-pages`)
when the step touches their area. Small conventional commits in English.

**5. Gates.** `local-gate` (lint, typecheck, unit tests, invariants), plus `pnpm test:e2e` when the
step's criteria name a user flow. The stop hook runs the fast half after every turn; the e2e suite
is yours to run before the pull request.

**6. Review and walk.** Run the `reviewer` agent on the diff, then the `owner-proxy` agent on the
running app for any step that changes a page. Fix every blocking review finding and every
`would_embarrass` observation — at most two rounds, then the rest travel to the owner marked
unresolved. Then `qa-gate` and `pre-pr-checklist`.

**7. Pull request.** Push the branch and open a **draft**:

```bash
git push -u origin HEAD
gh pr create --draft --title "feat: step 2 — schema and access" --body-file <file>
```

The body (English) lists the criteria with their tests, what was not verified, and the decisions
made. On a draft only the quick CI job runs; wait for it (`gh run list --branch <branch>`,
`gh run view <id>`) — red is your work, see `ci-failure-triage`. The end-to-end job runs when the
owner presses Ready, so run `pnpm test:e2e` locally first: it must not be the owner who finds out.

**8. Record and report.** Append one row to `docs/progress-log.md` (English) and any new decision to
`docs/08-decisions-and-open-questions.md`, commit, push. Then the `owner-report` skill: the report
in the owner's language ends with the exact clicks to merge.

## What only the owner does

| The owner | Why it is not yours |
|---|---|
| merges and un-drafts pull requests | the only human review this project has |
| creates accounts and pastes secrets (Supabase, Google Cloud, Cloudflare, domain, LLM key) | credentials never pass through the session |
| starts a session with `AI_WORKER_MODE=bootstrap` or `ci-bootstrap` | those modes unlock the gates' own configuration |
| decides product questions and anything that costs money | it is his product and his money |

When you need one of these, stop at a clean commit and ask in one message with exact instructions
(the `owner-report` skill's "What I need from you" block).

## Stop conditions

Name which one applied in the report: step done · blocked on the owner · plan proved wrong
(report what you found; do not silently build a different design) · review rounds exhausted ·
the harness is degraded and the gates cannot be trusted.
