# The development harness

This repository carries the ai-worker project template, adapted for Funda. It decides how work is
done here — what is checked after every turn and every commit, what a session may not touch, how
work is reviewed and reported — and leaves the product to `docs/` and `CLAUDE.md`.

```
.claude/
  settings.json            permissions + hooks          (settings.README.md explains every entry)
  hooks/                   24 guards and records         (bash; lib/ holds shared helpers and the
                                                          invariants checker)
  agents/                  10 subagents                  (agents/README.md)
  skills/                  35 loaded skills              (skills/README.md)
  security-guidance.md, security-patterns.yaml, review-false-positives.md
.ai-worker/
  project-profile.yml      the project's facts: commands, paths, policies, owner   (committed here)
  funda-invariants.json    the configuration of the non-negotiables check
  protected-paths.txt      extra paths scope-guard refuses
  skills-parked/           60 template skills, installed but not loaded (README.md says when)
  tools/                   check-harness.sh · check-profile.py · build-capabilities.py · manifest.py
  install-manifest.yml     sha256 of every governed file
  *.template.yml, *.schema.yml
```

## What changed from the template, and why

| Change | Why |
|---|---|
| **New hooks**: `prod-guard.sh` (live environments), `invariants-guard.sh` (the project's non-negotiables on every commit) | The template protects the repository; Funda also has a running product and seven written promises |
| **New checker** `hooks/lib/funda-invariants.mjs` + `funda-invariants.json` | Private lyrics, English-only, no payment SDK, no exposed secrets, catalogue parity, frozen migrations — mechanically, every turn and every commit |
| `stop-verify.sh`: fixed the profile path for the default branch (`code_host` → `supplied.code_host`); list parsing for every `yq` flavour; untracked files count as changed; a missing `package.json` script or tool is reported as needs_toolchain instead of failing the turn; typecheck can be blocking; runs the invariants | The gate silently compared against HEAD, read a language called "-" under go-yq, and would have blocked every turn of a greenfield project before its scripts existed |
| `scope-guard.sh`: `.env.example` is writable; the profile, protected paths and invariants config are protected unless `AI_WORKER_MODE=bootstrap`; the rest of `.ai-worker/` always; reads its payload without `jq` | The profile names the commands the gates run — editable profile, editable gate. Without `jq` the guard used to see no path and allow every write |
| `commit-msg-guard.sh`: reads heredoc messages; enforces a declared commit convention and the declared language | Claude Code writes almost every commit as a heredoc, which the guard read as a two-word subject |
| `generated-file-guard.sh`: drizzle-kit journals, `next-env.d.ts`, and any already-committed migration | A committed migration may have run somewhere; editing it forks history from reality |
| `blob-guard.sh`: icons, images and fonts under 256 KB are allowed | It blocked every binary, so `create-next-app`'s favicon would have stopped build step 1 |
| `dependency-guard.sh`: removed the "no --save flag" advisory | It was true of no install it fired on (npm saves by default since v5; pnpm, yarn, bun always do) |
| `session-start.sh`: reports missing `jq`/`git`/`perl`/`python3`/PyYAML first; prints the branch and the last progress-log row | A missing `jq` turns most guards into silent allows |
| `subagent-report-guard.sh`: a contract for the new `owner-proxy` agent | Its `not_walked` field is what keeps an unwalked flow from reading as checked |
| `settings.json`: pnpm, node, local Supabase and draft-PR `gh` allowed; hosted Supabase, `gcloud`, `docker push`, `gh secret` denied; `.env` rules narrowed; CI protection moved to the hook | See `.claude/settings.README.md`, which marks the three widenings |
| 60 skills parked, 8 Funda skills added | 87 descriptions (~43k characters) exceeded what a session lists in full; the loaded set is ~17k |
| `tools/` added | The template referenced `scripts/check-profile.py`, `build-capabilities.py`, `manifest.py` and `check-harness`, none of which shipped |
| Profile committed and pre-filled; `owner`, `work_source`, `gates`, `typecheck_gate`, `worktrees` added to the schema | No console supplies the profile here; no tracker supplies the tasks |

## Everyday commands

```bash
bash .ai-worker/tools/check-harness.sh            # is this machine ready, is the harness intact
node .claude/hooks/lib/funda-invariants.mjs --all # the non-negotiables on the whole tree
python3 -I .ai-worker/tools/manifest.py verify     # has any governed file changed
```

## Changing the harness

Harness files are protected from the sessions they govern. To change one, the owner either edits it
himself or starts a session with `AI_WORKER_MODE=bootstrap` (profile, invariants config, protected
paths) or `AI_WORKER_MODE=ci-bootstrap` (workflows). Hooks and settings are protected in every mode:
those the owner edits by hand. After any change:

```bash
python3 -I .ai-worker/tools/build-capabilities.py
python3 -I .ai-worker/tools/manifest.py build
```

CI verifies the manifest, so a forgotten rebuild fails the pull request instead of going unnoticed.

## Known limits

- **Bash can write anywhere in the repository.** scope-guard and the settings deny bound the Edit and
  Write tools; a `cat > file` is bounded only by the commit-time guards and review. This is the
  template's stated residual hole, unchanged.
- **The hooks need `jq`, `git`, `perl`, `python3` (with PyYAML) and `node`.** `check-harness.sh`
  says which are missing; `session-start.sh` repeats it at the start of every session, into the
  session's context.
- **prod-guard sees the command line, not what a script does.** A script that reads a production URL
  from a file would pass; that is why production credentials exist only in GitHub and Cloud Run.
- **Advisories from the template's guards are visible in the transcript, not always to the model.**
  A hook that exits 0 with a message on stderr is shown to the person (in verbose/transcript view)
  rather than fed to Claude. The guards that matter most here block with exit 2, whose message
  Claude does receive; `session-start.sh` now reports on stdout (which SessionStart adds to the
  context) and `stop-verify.sh` / `invariants-guard.sh` send their notes as a `systemMessage`.
  The template's advisory-only guards (`claim-guard`, `test-edit-guard`, `lockfile-guard`, the
  advisory half of `commit-msg-guard`) were left as designed.
- **skill-hint matches English trigger phrases.** Prompts in Russian rarely match; Claude still picks
  skills by their descriptions.
