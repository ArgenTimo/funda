# Parked skills

Template skills that are in the repository but not loaded into sessions. Claude Code loads skills
only from `.claude/skills/`, so a skill here costs nothing per turn — and is not picked automatically.

**Two ways to use one.** Read it by path when the situation in the right-hand column arises (the
Funda skills already point at the ones they need), or restore it for good:

```bash
mv .ai-worker/skills-parked/<name> .claude/skills/
python3 -I .ai-worker/tools/build-capabilities.py && python3 -I .ai-worker/tools/manifest.py build
```

Restoring is a harness change: `.ai-worker/` is protected, so it happens in a session the owner starts
with `AI_WORKER_MODE=bootstrap`, or by the owner running the two lines above himself. Keep the
loaded set small — see `.claude/skills/README.md` for why.

| Skill | When it comes back |
|---|---|
| `absent-versus-unavailable` | read by path for the FX-rate fallback |
| `actionable-errors` | restore if error messages become a review theme |
| `allowlist-is-not-a-boundary` | read by path before adding an allow entry |
| `api-change-discipline` | restore if a public API for other clients appears (native apps in v0.3) |
| `atomic-install` | only for upgrading the harness itself |
| `background-work-discipline` | restore if more than the daily FX refresh runs in the background |
| `backwards-compatible-change` | restore once production has real data and rolling deploys matter |
| `bounded-continuation` | funda-workflow states its own stop conditions |
| `capability-narrowing` | read by path before editing settings.json |
| `change-measurement` | only for tuning prompts or rules of the harness |
| `change-routing` | CLAUDE.md's folder layout is the routing table for this repository |
| `ci-bootstrap` | CI ships with the repository; read by path in an AI_WORKER_MODE=ci-bootstrap session |
| `combinatorial-test-design` | read by path for module-toggle test matrices |
| `concurrency-and-leases` | restore if a scheduled job must run exactly once |
| `configuration-and-defaults` | restore if configuration grows beyond the documented env vars |
| `container-image-hygiene` | read by path in build step 10 (Dockerfile) |
| `context-budget` | read by path when a skill that should have fired did not |
| `correction-round` | read by path when a review returns changes_required |
| `coverage-report-review` | restore if a coverage threshold is ever proposed |
| `crash-safe-writes` | no files written by the app; data lives in Postgres |
| `data-in-artifacts` | restore once real listener data exists (PR bodies, fixtures, logs) |
| `derived-artifact-freshness` | read by path when editing the Drizzle schema or en.json (migrations and catalogues are derived from them) |
| `egress-policy` | restore when adding any new external host |
| `event-loop-blocking` | restore if server latency rises with low CPU |
| `evidence-over-report` | claim-guard.sh and the report templates carry the rule |
| `finding-waiver-expiry` | no scanner waivers yet |
| `git-invocation-safety` | the app never runs git |
| `harness-integrity` | session-start.sh and tools/manifest.py do this mechanically |
| `http-service-virtualization` | restore when a test would otherwise call a real third party |
| `idempotent-external-effects` | restore for v0.3 (Mercado Pago payments, refunds, webhooks) |
| `implementation-loop` | read by path from funda-workflow (step 4) |
| `integration-adapter-contract` | restore for v0.3 (payment provider), or the FX adapter grows |
| `legacy-code-changes` | greenfield repository |
| `monorepo-workspaces` | one package.json |
| `observability-discipline` | restore with step 10 (Sentry) if logging grows |
| `pagination-and-cursors` | restore for v0.2 (artist catalogue, map lists) |
| `performance-claims` | read by path before claiming a speed-up |
| `post-change-smoke` | restore once a deployed environment exists (after step 10) |
| `process-hardening` | the app never starts another program |
| `property-based-testing` | restore if fast-check is added (toolchain.typescript.property) |
| `recorded-fixtures` | restore with http-service-virtualization |
| `redacted-view-writeback` | no redacted views |
| `requirement-traceability` | funda-workflow maps criteria to tests directly |
| `resource-cleanup` | restore if realtime subscriptions leak in long sessions |
| `review-false-positive-curation` | read by path when adding a row to review-false-positives.md |
| `shell-script-discipline` | read by path when editing hooks or scripts |
| `static-analysis-security-triage` | restore when a SAST tool is configured (toolchain.typescript.sast) |
| `structural-boundaries` | read by path when writing a new rule into the harness |
| `telemetry-cardinality` | no metrics pipeline |
| `test-data-management` | restore when seed and fixtures start interfering |
| `test-impact-selection` | restore when the unit suite gets slow enough to matter |
| `third-party-outage-behaviour` | restore for v0.3; until then the FX and Turnstile notes in the Funda skills cover it |
| `ticket-intake` | read by path from funda-workflow (step 1) |
| `ticket-plan` | read by path from funda-workflow (step 3) |
| `ticket-scope-signals` | restore if steps keep growing past their description |
| `tool-output-bounding` | restore if command output starts flooding sessions |
| `tracker-report` | there is no tracker; owner-report replaces it |
| `ui-regression-review` | restore if screenshot baselines are added (has_snapshot_baselines) |
| `untrusted-repository-content` | read by path before running a script a new dependency ships |
| `worktree-workflow` | the profile sets worktrees: false (one owner, one local Supabase) |
