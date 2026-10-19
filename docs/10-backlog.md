# 10 — Backlog

Requests that are not a step of `07-build-plan.md`. A request from the owner is written here first —
one row, in English, with acceptance criteria — and confirmed by the owner before work starts, so
the reviewer has something to check the change against. Newest last.

| Id | Date | Request | Acceptance criteria | Status | Pull request |
|---|---|---|---|---|---|
| 1 | 2026-10-19 | Rates for bars only, as a free list; payout details easy to attach, a friend's account included | Listeners never receive rates from any public view or page; `public_artist.rates` is null until "show my rates to bars" is on. An artist adds, edits, reorders and deletes rate lines (label, kind from "thank-you" to per set, amount, currency). A payout method accepts a pasted CBU/CVU (checked), an alias (checked) or a link without https://, and an optional account holder shown to listeners. Ownership tested for every rate id | in review | #5 |
