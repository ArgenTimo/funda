# `.claude/skills` — index (Funda)

35 skills: 27 from the ai-worker template that carry their weight in this project, and 8 written
for Funda. Sixty more template skills are **parked** in `.ai-worker/skills-parked/` — installed in
the repository, not loaded into sessions. `.ai-worker/skills-parked/README.md` says when to bring
each one back.

## Why park instead of keeping all of them

Every installed skill's name and description is loaded into every turn. With all 87 installed,
the descriptions alone were about 43,000 characters, and in practice the session listing showed
full descriptions for only the first ~40 skills — the rest appeared as bare names, which for a
skill that relies on its description to be picked is the same as not being installed (the
`context-budget` skill's "installed and never loads"). The kept set is about 17,000 characters.

The rule for keeping a skill: it applies to work this project does in v0.1, and nothing else in
the harness already covers it. A parked skill is one `mv` away (see the parked README).

Rules every skill here obeys, from the template: only `project-bootstrap` writes project facts;
unknown stays `null`; a check that did not run is never reported as passed; nothing approves its
own work.

## Funda

| Skill | Read when |
|---|---|
| `funda-workflow` | the start of any task — intake, branch, plan, build, gates, review, PR, report |
| `owner-report` | the end of every task, and whenever the owner must act |
| `funda-invariants` | before the first edit; when the invariants check fires |
| `supabase-access` | a table, query, server action, policy, view or realtime channel |
| `anonymous-public-actions` | a route under `app/api/` or any form submitted without an account |
| `money-and-status-machines` | an amount, a currency, an exchange rate, a status or a transition |
| `i18n-and-rtl` | any text a person sees, a locale, a date, a layout direction |
| `mobile-first-public-pages` | a public page, its client components or its dependencies |

## Delivery (template)

| Skill | Stage |
|---|---|
| `project-bootstrap` | only in a session started with `AI_WORKER_MODE=bootstrap` |
| `decision-arbitration` | choosing between options, citing what justifies the choice |
| `local-gate` | lint, typecheck, tests, invariants, run locally |
| `result-review` | judging the result before the owner sees it |
| `qa-gate` | five adversarial passes when the change feels finished |
| `pre-pr-checklist` | before opening or updating the pull request |
| `pr-lifecycle` | the draft pull request, its description, review threads |

The orchestrator-mode skills (`ticket-intake`, `ticket-plan`, `implementation-loop`,
`correction-round`) are parked: nothing here starts a run "in a mode". `funda-workflow` reads their
methods from the parked folder by path.

## Engineering discipline (template)

| Skill | Read when |
|---|---|
| `schema-migration-safety` | a model change or a migration |
| `database-query-safety` | adding or changing a query; anything slow only in production |
| `input-validation-boundary` | an endpoint, a form, a parser |
| `closed-enum-sync` | adding a value to a status, a locale list, a module list |
| `feature-flag-discipline` | module toggles in `account.modules` |
| `caching-and-invalidation` | Next.js caching, the FX cache, anything stale only sometimes |
| `time-and-clocks` | schedules, the 12-hour review window, time zones (Salta vs UTC) |
| `encoding-and-normalisation` | names and text in 25 locales |
| `destructive-operations` | before anything that removes rather than changes |
| `documentation-discipline` | a change made a statement in `docs/` false |

## Tests (template)

| Skill | Read when |
|---|---|
| `requirements-based-tests` | writing any test |
| `generated-test-review` | after writing tests — the audit for model-written ones |
| `fakes-over-mocks` | a test that touches Turnstile, the FX API, Supabase Auth |
| `flaky-test-management` | a result differs between runs of one revision |
| `fix-versus-muffling` | the moment a failing check turns green |
| `known-failure-signatures` | a test fails in a way the change does not explain |
| `ci-failure-triage` | CI is red and the local gate passed |

## Security and policy (template)

| Skill | Read when |
|---|---|
| `diff-security-scan` | every review; before pushing an auth or input-handling change |
| `secret-handling` | configuration, environment variables, integrations |
| `language-policy-guard` | before committing — English only (the invariants check is the mechanical half) |
