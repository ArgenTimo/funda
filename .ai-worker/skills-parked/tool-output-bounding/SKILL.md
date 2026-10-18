---
name: tool-output-bounding
description: >-
  A command's output can be arbitrarily large, and where it is truncated decides whether the model
  reasons about a result or a fragment. Covers the recorded limit against the injected one,
  truncating the middle, and announcing it inside the text. ACTIVATE when command output enters a
  session. Triggers on "the output is huge", "truncate the log", "too much output". MUST NOT
  truncate silently — a fragment that does not say it is one is read as the whole thing.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The failure

A test run prints forty thousand lines. Something takes the last two thousand and hands them over.
The model reads them, sees the summary line, and reports the suite as passing — and the three
failures were in the part that was cut.

Nothing errored. The output was real. The conclusion is wrong and nothing in the transcript says why.

## Two limits, not one

They answer different questions and collapsing them loses one of the answers:

| Limit | Applies to | Sized for |
|---|---|---|
| record | what is written to the log or the run record | diagnosis after the fact — can be generous |
| inject | what enters the model's context | the budget the turn actually has — much smaller |

A hook may produce a megabyte for the record while fifty kilobytes reach the model. With one shared
limit you either lose the diagnostic detail or spend the context on it, and both are avoidable.

## Truncate in the middle

The head carries the command, the environment, the first failure. The tail carries the summary and
the exit status. **The middle is the repetitive part**, and it is the part to drop.

Tail-only truncation is the common default and the worst one for test output: it keeps the summary
and discards the failures the summary is counting.

## The truncation announces itself, inside the text

```
… 37,412 lines omitted (limit 2,000 lines / 50 KB) …
```

Not in a separate field, not in a log line beside it — **in the text the model reads**. A field the
model does not see does not exist for the purpose of stopping it drawing a conclusion, and a fragment
that does not say it is a fragment reads exactly like the whole thing.

An explicit marker also gives the model somewhere to go: it can re-run narrowly, grep for the part it
needs, or say plainly that it could not see the whole output.

## Bound at the boundary

Apply the limit where the value **enters** the context, not where it was produced. A helper that
returns the whole string and trusts every caller to bound it will meet the caller that does not, and
that caller will be the one added later under time pressure.

## Prefer a narrower command to a bigger budget

The best fix for output that does not fit is usually not more room. `--quiet`, `--tb=short`, a
targeted path, a grep for the failures — all produce a result that fits and is *more* readable. Ask
what the output is being read **for** before deciding how much of it to carry: the question is
usually "did it pass, and if not what failed", and that answer is a few hundred bytes.
