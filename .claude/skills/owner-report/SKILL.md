---
name: owner-report
description: >-
  The report the owner reads at the end of a step or when work is blocked — written in his
  language, about the product rather than the code, with exact steps to check it by hand and to
  merge. Plus the English row in docs/progress-log.md. ACTIVATE at the end of every task and
  whenever the owner's action is needed. Triggers on "report", "what changed", "status". MUST NOT
  claim a check that did not run, or describe code.
metadata:
  scope: project
  author: funda
user-invocable: true
disable-model-invocation: false
---

## Who reads it

The owner is a backend engineer (Python, Postgres, LLM systems) and a musician. In this project he
writes no code and does not review it line by line — he delegated that. He reads the report on his
phone, decides whether to merge, and checks the result himself. Write for that: lead with what he
can now see or do and how to check it; keep the technical part to a few lines he can skim; put the
detail in the pull request.

Language: `supplied.owner.report_language` (Russian). The repository stays English; the report is
chat, not a file. Translate the reviewer's and the owner-proxy's findings into plain words. Technical
terms are fine (he knows Postgres, RLS, CI); walls of file names and stack traces are not.

## The template (headings translated into the report language)

```
<Step N — name>: <done | blocked | partly done>

What you can see now
- <one line per visible change, in product terms: "the listener page shows the next 3 songs">

How to check it yourself (5 minutes)
1. <exact command or link: "run `pnpm dev:lan`, then on your phone (same Wi-Fi) open
   http://<the address it prints>:3000/es/a/demo/live">
2. <what to tap, what you should see>
   (If the app needs to be running locally, give the one command that starts it.)

What I decided for you
- <decision> — <why, one line>. Recorded in docs/08.

Under the hood (3 lines at most)
- <the technical shape of the change: "RLS on every table, public views, 41 unit tests">

Not checked automatically
- <what no test covered: a real phone, a real QR scan, slow bar Wi-Fi, a payment app>

What I need from you
- <action> — <exact clicks or command> — <why it is needed>
(omit the block when nothing is needed)

To accept the step
1. Open <pull request URL> and press "Ready for review" — that starts the full CI run (with the
   end-to-end tests; on a draft only the quick checks run).
2. Wait until every check is green. If one is red, tell me — do not merge.
3. Press "Merge pull request" → "Confirm".
4. Write "merged" here and I will start the next step.

Next: <the next step in one line>
```

## Rules that make it worth reading

- **Only claims something backs.** A check you ran, a screenshot the owner-proxy took, a CI run. If
  a line has no backing, it does not go in. "Not checked automatically" is never empty.
- **Unresolved is said as unresolved**, with how many rounds were tried.
- **No zeros as news.** Do not report "0 tests failed" as an achievement or list empty sections.
- **Short.** One screen on a phone. Detail lives in the pull request, which he can open if he wants.
- **Questions carry options.** "A or B? A means …, B means …" — a closed question is answered in
  five seconds.

## The progress log row (English, committed)

`docs/progress-log.md` is a table, newest last:

```
| 2026-10-21 | step 2 | schema and access | done | #3 | RLS on every table; public views; 41 unit tests |
```

Date (UTC) · step or backlog id · name · outcome (`done`, `blocked`, `partial`) · pull request ·
one line of what is true now. `session-start.sh` prints the last row at the start of every
session, so write it for a reader arriving cold.
