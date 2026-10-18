You are starting work on Funda in this repository. I am the owner. I am a backend engineer, but in
this project I write no code and do not review it line by line — you implement everything, and you
make the ordinary technical choices within the docs.

1. Read `CLAUDE.md`, then `docs/01` to `docs/10` in order, then `.ai-worker/README.md` and
   `.claude/skills/README.md`. The docs are the source of truth.
2. Run `bash .ai-worker/tools/check-harness.sh` and `node .claude/hooks/lib/funda-invariants.mjs --all`.
   If the harness reports a failure, stop and tell me exactly what to install or fix.
3. Before writing code, reply with:
   - the product in your own words, five lines at most;
   - contradictions or gaps you found in the docs, each with the option you propose;
   - anything you will need from me during the first three steps (accounts, keys, decisions), so I
     can prepare it.
4. Then follow the `funda-workflow` skill for build step 1 of `docs/07-build-plan.md`: branch, plan,
   build, gates, reviewer, owner-proxy, draft pull request, progress-log row, and a report with the
   `owner-report` skill. Stop after the report and wait for me to merge.

Hard rules, repeated from `CLAUDE.md` because they matter most:
- everything in the repository is English; you talk to me in Russian;
- listeners never register;
- `song.lyrics_chords` never reaches a public page, API response, view or realtime payload;
- no money moves through the platform in v0.1;
- every module works on its own;
- never merge, never un-draft, never touch production — local Supabase only.
