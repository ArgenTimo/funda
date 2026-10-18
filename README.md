# Funda

A web app for live music in bars and on the street: a QR code at the stage opens a page where
listeners see what is playing, vote, request songs and drop money into a virtual guitar case — no
account, no app to install. Artists run their show from a stage mode on their phone; venues book
artists and get their own tip QR.

This repository starts with the product documentation (`docs/`), the rules for Claude Code
(`CLAUDE.md`), CI and deploy workflows, and a development harness (`.claude/`, `.ai-worker/`) that
checks every turn and every commit. Claude Code writes the application code, one
step of `docs/07-build-plan.md` at a time, each as a draft pull request the owner merges.

## Step 0 — set up the machine (once, about 30 minutes)

**1. Install the tools.** macOS with Homebrew shown; on Linux use the distribution's packages.

```bash
brew install node@22 pnpm jq gh gitleaks   # the Supabase CLI comes with `pnpm install` (since build step 1)
python3 -m pip install --user pyyaml   # if pip says "externally-managed-environment": brew install pyyaml
# Docker Desktop: https://www.docker.com/products/docker-desktop — start it once
```

**2. Check that everything is there.**

```bash
bash .ai-worker/tools/check-harness.sh
```

Every `FAIL` must be fixed; `warn` lines are fine for now (the configuration ones go away in step 3
below and in build step 1).

**3. Put the repository on GitHub.**

```bash
gh auth login
git init -b main && git add -A && git commit -m "chore: starter repository"
gh repo create funda --private --source . --push
```

**4. Record the repository in the profile** — the one session that may change the harness
configuration:

```bash
AI_WORKER_MODE=bootstrap claude
```

and say: *"Run project-bootstrap: record the GitHub repository in the profile, then check the harness."*
Merge the pull request it opens.

**5. Start building.** Open a normal session (`claude`) and paste `STARTER_PROMPT.md`.

## How a step goes

1. You write *"next step"* (or describe something new — it goes into `docs/10-backlog.md` first).
2. Claude Code works on its own branch: code, tests, review by a second agent, a walk through the
   app on a phone-sized screen by a third. It may ask you product questions.
3. You get a report in Russian: what changed, how to check it yourself in five minutes, what it
   decided for you, what it could not verify, and a link to the draft pull request.
4. On the pull request: **Ready for review** → wait for the green checks → **Merge**. Write
   *"merged"* in the chat. The next step starts from there.

To see the app on your phone while developing: `pnpm dev:lan`, then open the address it prints
on the same Wi-Fi.

## Run it locally

Docker must be running.

```bash
pnpm install
pnpm exec supabase start   # local Postgres, Auth, Studio; the first run downloads images (a few minutes)
pnpm env:local             # writes .env.local from the local stack (keeps values you added yourself)
pnpm db:migrate && pnpm db:seed
pnpm dev                   # http://localhost:3000 — or `pnpm dev:lan` for a phone on the same Wi-Fi
```

`pnpm exec supabase stop` shuts the stack down; the data survives until `pnpm exec supabase db reset`.

**Signing in to the dashboard locally.** Put your email in `.env.local` as `SEED_ADMIN_EMAIL=...`
and run `pnpm db:seed`. Open http://localhost:3000/es/sign-in **on the computer**, ask for a link,
and open the mail at http://127.0.0.1:54324 (the local mail catcher) in the same browser. A phone
cannot finish a local sign-in: the link points at the local Auth server on this computer.

## What only you do

- merge pull requests (nobody else can — the session is denied it);
- create accounts and paste secrets: Supabase, Google Cloud, Cloudflare Turnstile, a domain, an
  LLM API key for translations. Claude Code tells you exactly which, when they are needed, and
  never sees the values;
- start a session with `AI_WORKER_MODE=bootstrap` or `AI_WORKER_MODE=ci-bootstrap` when the harness
  configuration or the CI workflows must change;
- decide anything about the product or anything that costs money.

## Where things are

| Path | What |
|---|---|
| `docs/01-…09-` | the product: design, architecture, data model, routes, payments, i18n, build plan, decisions, competitors |
| `docs/10-backlog.md` | requests outside the plan |
| `docs/progress-log.md` | one row per finished step |
| `CLAUDE.md` | the rules Claude Code follows here |
| `STARTER_PROMPT.md` | the first message of the first building session |
| `.ai-worker/README.md` | the harness: what it checks, what changed from the template, its limits |
| `.github/workflows/` | `ci.yml` on every pull request; `deploy.yml` on merge, off until build step 10 |
