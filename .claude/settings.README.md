# `.claude/settings.json` — rationale

One row per entry actually present in the file. Keep it in sync: a permission nobody can explain
is a permission nobody should have granted.

This is the ai-worker template adapted for Funda. The generic rows are unchanged; the rows marked
**Funda** were added for this project, and the three marked **widened** loosen the template on
purpose — each is a decision the owner made, recorded here with its reason, which is the only way
a widening is allowed to happen.

## Hooks

| Entry | Why it's here |
|---|---|
| `PreToolUse` → `Edit\|Write\|MultiEdit` → `scope-guard.sh` | Blocks a write outside the repository and any write to a protected path: CI config (unless `AI_WORKER_MODE=ci-bootstrap`), `.git/config`, `.env*` except `.env.example`, this settings file, the hooks, and the harness configuration under `.ai-worker/` (unless `AI_WORKER_MODE=bootstrap`). The hook reads the resolved path, which is what a symlink or a `../` escape defeats. |
| `PreToolUse` → `Edit\|Write\|MultiEdit` → `test-edit-guard.sh` | Advises when a test and the code it covers change in one turn — the shape of weakening a test to go green. |
| `PreToolUse` → `Edit\|Write\|MultiEdit` → `generated-file-guard.sh` | Blocks edits to generated files (lockfiles, build output, the drizzle-kit journal) and to a migration that is already committed. |
| `PreToolUse` → `Bash` → `prod-guard.sh` | **Funda.** Runs on every command with no `if` filter: the check is a few greps, and it should not depend on how a filter treats compound commands such as `cd x && supabase db push`. Blocks commands that act on a live environment: hosted Supabase, `drizzle-kit push`, `gcloud` changes, `docker push`, a database URL to a non-local host. Production changes only through the deploy workflow. |
| `PreToolUse` → `Bash(git commit*)` → `secret-scan.sh` | Scans the staged diff for credentials — `gitleaks` when installed, otherwise `security-patterns.yaml`. |
| `PreToolUse` → `Bash(git commit*)` → `invariants-guard.sh` | **Funda.** Runs `supplied.gates.invariants_cmd` on the staged files: private lyrics, English-only, banned payment SDKs, secret exposure, catalogue parity, frozen migrations. Blocks on a violation. |
| `PreToolUse` → `Bash(git commit*)` → `commit-msg-guard.sh` | Refuses empty and filler subjects and `--no-verify`. Reads heredoc messages correctly. Enforces conventional commits and the English-only rule because the profile declares both. |
| `PreToolUse` → `Bash(git commit*)` → `debug-artifact-guard.sh`, `blob-guard.sh`, `lockfile-guard.sh` | Conflict markers, debugger statements and focused tests; large or binary files; a manifest and lockfile out of step. |
| `PreToolUse` → `Bash(git push*)` → `pre-push-guard.sh` | Never the default branch, never force, never behind its own remote. |
| `PreToolUse` → `gh pr create` → `pr-create-guard.sh` | Draft-first. The owner un-drafts and merges. |
| `PreToolUse` → package installs → `dependency-guard.sh` | Blocks a name one typo away from a popular package. |
| `PreToolUse` → destructive git → `history-guard.sh` | Blocks losing uncommitted work. |
| `PreToolUse` → `gh`/`glab` → `remote-destructive-guard.sh` | May create and update; may not delete, close, approve or release. |
| `PostToolUse` → `edit-sanity.sh`, `output-secret-guard.sh` | Does the file still parse; did a command print a credential. |
| `Stop` → `stop-verify.sh` | Lint, tests, the typecheck (blocking: `typecheck_gate: blocking`) and the project invariants, from the profile. A command whose `package.json` script does not exist yet is reported as needs_toolchain, not run and not passed. |
| `Stop` → `claim-guard.sh` | Advises when the final message claims green without a green run after the last edit. |
| `SessionStart`, `UserPromptSubmit`, `SubagentStop`, `PreCompact`, `SessionEnd`, `Notification` | Harness integrity and missing tools (jq first), skill hints, subagent report shape, run records. None of them blocks. |

Every hook carries a loop guard or never blocks twice; none can trap a session.

## Permissions — `allow`

Read-oriented git and text tools from the template, plus for Funda:

| Entry | Why |
|---|---|
| `pnpm *`, `node *` | The whole toolchain runs through these. **Widened:** both can run arbitrary code (`pnpm dlx`, `node -e`), so they are as broad as a shell. The alternative is a permission prompt on nearly every step for an owner who cannot judge the command. The hooks still run on every allowed command — allowing a command skips the prompt, never the guards. |
| local `supabase` subcommands | `start`, `stop`, `status`, `db reset` (local), `migration new`, `gen types --local`. Everything hosted is denied below and blocked by `prod-guard.sh`. |
| `gh pr create/view/edit/comment/checks/diff`, `gh run list/view` | Draft pull requests and reading CI. Merge, ready, review and delete are denied. |
| `mkdir`, `cp`, `mv`, `touch`, `chmod +x`, small text tools | Ordinary file work. `xargs` is deliberately absent: it runs whatever it is fed. |
| `.ai-worker/tools/*` | The harness's own check scripts. |

## Permissions — `deny`

| Entry | Why |
|---|---|
| `sudo`, `rm -rf /`, `rm -rf ~` | ordinary blast-radius limits |
| `git push --force`, `--no-verify`, `--no-gpg-sign` | history a review was based on; skipping the project's own hooks |
| `git checkout main/master` | work happens on a step branch |
| `gh pr merge`, `gh pr ready`, `gh pr review`, `gh release`, `git tag` | merging, un-drafting, approving and releasing are the owner's decisions |
| `gh repo delete`, `gh secret`, `gh variable` | **Funda.** Repository settings and CI secrets are the owner's |
| `env`, `printenv` | a credential-read primitive |
| `curl`, `wget` | arbitrary egress; packages come through pnpm |
| `.env`, `.env.local`, `.env.*.local`, `.env.development`, `.env.production`, `.env.test`, `.env.preview` | **Widened:** the template denied `.env*`, which also blocked `.env.example` — the committed file that lists variable NAMES with no values and that every new machine needs. Real values live in `.env.local`, written by `pnpm env:local` from `supabase status`, never opened by the model. |
| `supabase db push/link/projects/secrets/functions deploy`, `gcloud *`, `docker push`, `drizzle-kit push` | **Funda.** The live product changes only through the deploy workflow after the owner merges. `prod-guard.sh` covers the spellings a prefix rule misses. |
| `.git/config`, `.git/hooks/**`, `.claude/settings.json`, `.claude/hooks/**` | a guard that can rewrite its own rules is not a guard |

**Widened:** the template also denied `Edit`/`Write` on `.github/workflows/**` outright. A deny is
absolute — no mode can lift it — so CI could never change without the owner hand-editing this file.
CI configuration is now protected by `scope-guard.sh` alone, which allows it only in a session the
owner starts with `AI_WORKER_MODE=ci-bootstrap`. The same mechanism protects the profile and the
invariants configuration (`AI_WORKER_MODE=bootstrap`). Both modes are a deliberate human act: the
session cannot set its own environment.

The last row of the deny table is the one to defend hardest in review. Every other entry has a
plausible "just this once" story; this one is what stops the others from being edited away.
