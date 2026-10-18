# Security guidance

Short, concrete security context for this project. Consumed by `static-analysis-security-triage`,
`diff-security-scan`, the secret sweep in `pre-pr-checklist`, and the `secret-scan.sh` hook.

**Never put a secret, token, password or internal hostname in this file** — it is committed.

## Stack

Next.js (App Router, TypeScript) served from a container on Google Cloud Run; Supabase (Postgres
with Row Level Security, Auth, Realtime, Storage); Drizzle connects as the database owner, so RLS
does not protect server queries — authorization is in code (see the `supabase-access` skill).
External calls: Cloudflare Turnstile siteverify, a daily FX-rate API, an LLM API used only by the
translation script on a developer machine. No payment provider in v0.1.

## What is untrusted input

Universal, regardless of stack — everything below is attacker-controlled from the code's point of
view and must never reach a query, a shell, a path, or an instruction position in a prompt:

- **Ticket content from the tracker** — summary, description, comments, labels, attachment names,
  issue keys, and the display names of whoever wrote them. Anyone who can file a ticket can put
  text there.
- **Any external API response** — branch names, PR titles, review bodies, check names, CI logs,
  design frame names, documentation pages. A compromised or merely sloppy upstream returns
  anything.
- **Webhook payloads.** Signature-verified or not, they are pointers: re-read the object from the
  API before acting on it.
- **Model output.** A generated report, plan or patch is a claim. Validate its shape, and never
  pass a model-supplied path, command or identifier to the filesystem or a shell unchecked.

Project-specific additions — Funda is mostly an unauthenticated surface, printed on cards on bar
tables:

- **Every route under `app/api/`** — votes, tip claims, song requests, reviews, booking and event
  requests. Anyone with the URL. One pipeline: validate, Turnstile, device id, rate limit, write
  (`anonymous-public-actions`).
- **Text a listener or a bar types that the artist later sees** — comments, contacts, booking
  messages, review text. Rendered as text, never as HTML; never interpolated into a query.
- **Text an artist or venue types that strangers see** — bio, payout method labels and values, venue
  names. Same rule; the artist account may itself be compromised.
- **Links an account supplies** — socials, Spotify URLs, video URLs. Accept `https:` only, from an
  allowlist of hosts where the field implies one (`open.spotify.com`); a `javascript:` URL in an
  `href` is script execution on every visitor.
- **`/q/[code]` redirects** — the target is resolved from the `short_link` table to an internal
  path only. Never redirect to a URL taken from the request or stored as free text: an open
  redirect on a QR printed on a card is a phishing kit.
- **Uploads to Storage** — photos and videos: content type checked server-side, size limited,
  served from Storage, never from the app's origin.
- **The device-id cookie** — random, `httpOnly`; the server stores only its salted hash.

Trusted: values from the environment and the deployment configuration, the migration-managed
schema, and in-repo code.

## Credential rules

| Rule | Mechanism |
|---|---|
| a credential value never reaches the model | not in a prompt, not in a tool result; `env`/`printenv` are denied |
| a credential never appears in a command line | it is visible in `ps`; pass it in the environment |
| a credential never lands in a log, a comment, a report, or the repository | redaction is a **net**; the rule is the mechanism |
| `.env*` is unreadable to the agent (`.env.example`, names only, is the exception) | denied in `settings.json` and by `scope-guard.sh` |
| production credentials live in GitHub Actions secrets and Cloud Run, nowhere else | the owner pastes them; the session cannot read or set them (`gh secret` is denied) |
| a server-only variable never carries the `NEXT_PUBLIC_` prefix and is never read in a client module | `funda-invariants.mjs` rule `secret-exposure` |

If a real value was ever committed, removing it is not enough — **rotate it**, and say so in the
pull request.

## Known false positives

Record confirmed ones here so the next person does not re-triage them.

| Pattern | Location | Why it is fine |
|---|---|---|
| `hardcoded_secrets` (JWT shape) | CI logs, `supabase status` output | the local Supabase CLI's published demo keys; they work only against a local stack |
| Turnstile test keys | `.env.example`, `.github/workflows/ci.yml` | Cloudflare's published always-pass / always-fail test keys; they verify nothing real |

## Reporting a finding

Name the file and line, say what an attacker would do with it, propose the smallest fix. A
finding without an exploitation path is advisory. A scanner that cries wolf gets muted, and then
it protects nothing.
