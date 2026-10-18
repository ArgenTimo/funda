# Findings that look like defects in this project and are not

**Read this before reporting a finding, and before acting on one somebody else reported.**

A reviewer that is wrong three times stops being read on the fourth. The cost is not paid by the
reviewer — it is paid by the next real finding, which arrives to an audience that has learned to
skim. `static-analysis-security-triage` says a scanner that cries wolf gets muted, and then a real
finding arrives to a muted channel. This is that rule applied to review findings.

`security-guidance.md` owns the same list for **security scanning**. This file owns it for
**review**.

## How a row earns its place

A row is added when a finding was **investigated and found to be wrong**. It carries three things:
what the finding looks like, where, and **why it is not a defect** — naming the mechanism or the
document that makes it not one.

**This is not a place to put things.** A row without a reason is an excuse, and an excuse list is
how a review becomes decorative. When a row's justification stops being true, the row goes and the
finding becomes real again.

Two failures point in opposite directions, and only one of them belongs here:

- a **false positive** teaches people to ignore the reviewer — that is what this file prevents;
- an entry added to dismiss a finding that is **correct and merely unwelcome** teaches the reviewer
  to ignore the code. That disagreement belongs in the review's `objection` field, where a human
  sees both sides.

## True of the installed harness, in any repository

These come with the harness rather than with this project, so they are true here on the day it is
installed. Do not delete them; they describe deliberate behaviour of the guards.

| Looks like | Where | Why it is not a defect |
|---|---|---|
| `pre-push-guard.sh` protects several branch names at once | a repository where the default branch cannot be determined | Fail-closed, on purpose. `refs/remotes/origin/HEAD` is not set by an ordinary clone unless the server offered it, and where the default is genuinely ambiguous the guard protects every usual name rather than guessing one. An explicit override is cheap; a missed push to the default branch is not. See `lib/gitfacts.sh` |
| `pre-push-guard.sh` blocked a command that was not a push | any command containing the phrase inside a quoted string or a heredoc | Deliberately not narrowed. Matching the phrase rather than parsing the command line means a command that merely contains it is refused. Narrowing buys convenience at the risk of a false negative, and a guard whose failure mode is *allow* is not a guard |
| `session-start.sh` reported the harness degraded and the session ran anyway | session start | Intended. A `SessionStart` that refuses leaves nobody a session in which to fix what it refused over, and the first response to that is to disable the hook. It reports; whether a degraded harness may run a ticket is decided above the hook |
| `claim-guard.sh` said nothing about an honest report | any turn that hedged | A hedge switches it off by design. "This should work, I have not run the suite" is the report we want, and it has to stay cheaper to write than the alternative |
| `not_assessable` is non-empty in a review | any review report | **Expected.** A review claiming to have checked everything has checked nothing carefully. An empty `not_assessable` is the thing worth questioning |

## True of this project

`project-bootstrap` writes nothing here: it cannot know a false positive before a review has produced
one. Rows below are added by whoever investigated the finding, one per investigation.

| Looks like | Where | Why it is not a defect |
|---|---|---|
| *(none yet)* | | |

The first few rows usually arrive in the same shapes: a generated or vendored directory that reads
as unreviewed code, a test fixture that reads as a hardcoded secret, a compatibility shim that reads
as duplication, and a naming convention from a framework that reads as inconsistency. If a review
raises one of those and it turns out to be intended, that is a row — with the reason, and with
whatever in the repository makes the reason checkable.

## True of Funda

| Looks like | Where | Why it is not a defect |
|---|---|---|
| A view readable by `anon` that bypasses the base table's RLS ("security definer view" in the Supabase advisor) | every `public_*` view in `db/migrations/` | Deliberate: the public views ARE the anonymous read surface. Base tables have RLS and no `anon` policy; the views list their columns explicitly and filter rows, and `funda-invariants.mjs` refuses a private column or `select *` in any of them. See the `supabase-access` skill. A public view that is NOT named `public_*`, or that lacks the row filter, is a real finding |
| Server queries that ignore RLS | `server/`, `app/**/actions` via Drizzle | Drizzle connects as the database owner, so RLS never applies to it. Authorization is in code: every server action calls `requireAccount()` and compares the row's owner. A server action that takes an id and does NOT compare ownership is a real finding |
| Non-Latin text in the repository | `messages/*.json` except `en.json`, `messages/_native-names.json`, `e2e/fixtures/i18n/` | The declared foreign-data locations (`.ai-worker/funda-invariants.json`). Anywhere else it is a real finding, and the invariants check blocks it |
| A belarusian flag that is not the official state flag; a russian flag that is not the official state flag | `public/flags/be.svg`, `public/flags/ru.svg` | The owner's explicit decision, recorded in docs/08. Not a data error and not to be "corrected" |
| Listener contact fields that are optional everywhere, including on paid requests | public forms | "Listeners never register" (CLAUDE.md). Making a contact required is a product change, not a fix |
| The well-known local Supabase demo keys in CI configuration | `.github/workflows/ci.yml`, via `supabase status` | They are the CLI's published defaults for the local stack and grant nothing outside a runner. A real project key anywhere in the repository is a real finding |
| `prod-guard.sh` blocked a command that only mentioned a hosted-environment command in a quoted string | e.g. `git commit -m "docs: why supabase projects are created by hand"` with plain quotes | Fail-closed, like `pre-push-guard.sh` above: the command name is matched as a word outside heredoc bodies. Write the message as a heredoc, which the guard reads as data |
