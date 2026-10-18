---
name: known-failure-signatures
description: >-
  A red test whose cause is the environment rather than the code, and the command that tells the
  two apart. Each signature records its true cause, a discriminating command, and the decision
  rule with any second-order consequence. ACTIVATE when a test fails in a way the change does not
  explain. Triggers on "test fails locally", "passes in CI but not here", "unrelated failure".
  MUST NOT dismiss a failure that merely looks environmental — a row is earned by being
  discriminated once.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The failure this exists for

An unattended executor meets a red test whose cause is the machine — a missing system library, a
locale, an `~/.npmrc` setting, a git config the CI image applies and a laptop does not. It does the
reasonable thing and **fixes the source**, because that is what a red test usually means.

Every downstream check then agrees with it. The test goes green, the gate passes, the reviewer sees
a plausible diff. The defect that ships is not the environment problem — it is the code that was
changed to accommodate one.

This is distinct from a flaky test, which is what `flaky-test-management` handles. A flaky test
fails *sometimes* with no change. These fail *reliably*, on this machine, for a reason that is not
the code — which is precisely why they are convincing.

## A signature has four parts, and all four are load-bearing

```yaml
- signature: "test_distribution_package::rejects direct source package packing"
  true_cause: "ignore-scripts=true in ~/.npmrc suppresses the guard the test asserts"
  discriminate: "npm pack --dry-run; exits 0 with no guard output when the setting is present"
  decision: "not a code defect and not a blocker on its own"
  consequence: "the local publish path also bypasses the source guard here — prefer the CI publish"
```

**The signature** is exact — a test id, or an error shape a grep can match. "Sometimes the export
tests fail" is not a signature; it is a memory.

**The true cause** names the thing outside the repository.

**The discriminating command** is what makes this a skill and not a folklore file. It has to be a
command whose output *differs* between the two hypotheses, run in a minute, with the interpretation
of each outcome written down. Without it, the row is a licence to ignore a red test — which is a
worse failure than the one it prevents.

**The decision rule** says what to do, and it carries the **second-order consequence** where one
exists. The example above is the point: the same setting that makes the test fail also disables a
publishing guard, so knowing the failure is environmental changes which publish path you choose. A
decision rule that only said "ignore it" would have lost that.

## Using a row

1. The failure matches a signature exactly. A near-match is not a match — run the command anyway.
2. Run the discriminating command and read its actual output. **The row is not evidence; the
   command is.** A row asserts what the command will show, and if it shows something else the row is
   wrong and the failure is real.
3. Apply the decision rule, and act on the consequence if the row names one.
4. Report it. A run that passed because a failure was environmental is not the same as a run that
   passed, and the report should say which.

## Adding a row

A signature earns its place by being discriminated **once**, by hand, with the command recorded.
That is the whole admission criterion, and it is deliberately narrow: the value of this file is that
every row was established rather than assumed.

The moment to add one is right after you have just spent time on it — the investigation is done, the
command is in your scrollback, and the cost of writing it down is a minute. That cost is paid once;
the cost of not writing it is paid by everyone who meets the same failure.

## What must never go here

A failure you could not explain. "This one is flaky" belongs in `flaky-test-management`, with its
own discipline; "this fails for me" with no established cause belongs nowhere. A row with a weak
`true_cause` is how this file becomes a list of tests nobody has to take seriously, and at that
point it is doing the opposite of its job.
