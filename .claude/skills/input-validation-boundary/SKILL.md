---
name: input-validation-boundary
description: >-
  Where untrusted input becomes a typed value, and the rule that it happens once, at the edge,
  before anything downstream can assume. Covers what validation is for, why a check deep in the
  call stack is too late, and the difference between validating and sanitising. ACTIVATE when
  adding an endpoint, a message consumer, a file parser or a CLI argument. Triggers on
  "validate the input", "sanitize", "check the payload". MUST NOT validate the same value in
  two places — two validators disagree eventually, and the looser one is the one that runs.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Validate once, at the edge, into a type

Untrusted input arrives as bytes or strings. It crosses **one** boundary where it is checked and
turned into a value the rest of the system can rely on — a parsed object, a typed record, a
constrained integer. Everything past that boundary treats it as known-good, because it is.

The alternative — checking as you go — has three failures and they compound:

- **Two checks disagree.** Eventually, and silently, and the looser one is the one that runs on the
  path nobody tested.
- **Nothing knows what has been checked.** A function three layers deep cannot tell whether its
  caller validated, so it either re-checks (slowly, and see above) or assumes (wrongly, once).
- **The failure surfaces far from the input.** A database error about a constraint is the last place
  you want to learn that a request field was empty.

## Validating is not sanitising, and mixing them loses both

**Validation** decides whether input is acceptable and rejects it if not. **Sanitisation** modifies
input to make it acceptable.

Sanitising at the boundary throws away the fact that the input was wrong — a truncated field, a
stripped character — and the caller is told nothing. Then the stored value is neither what was sent
nor what was rejected, and no report says so.

Reject, and say what was wrong. Modify only where the transformation is the point (normalising
Unicode, trimming a trailing newline from a file) and where it is documented as part of the contract.

## Encoding for a destination is a third thing, and it belongs at the destination

Escaping for SQL, HTML, a shell or a path is **not** validation and does not happen at the input
boundary. It happens where the value is used, by the mechanism for that destination — a parameterised
query, a template's auto-escaping, an argument vector.

The reason is that the correct escaping depends on the destination, and a value escaped at input for
one destination is wrong for every other and double-escaped for the first. The classic symptom is
`&amp;amp;` in a page, and its cause is always escaping too early.

## What a boundary check covers

Shape and type. Range and length — a bound, always, because an unbounded string is an unbounded
allocation. Enum membership against the closed set. Cross-field consistency, where one field's
validity depends on another. And **presence**, distinguishing absent from empty from null, because
the three mean different things and a schema that conflates them cannot express "clear this field".

## The rejection is part of the contract

A rejection says which field, what was wrong, and what would be acceptable — without echoing the
value, which may be a credential somebody pasted into the wrong box.

And it is the **same** rejection every time. A validator that rejects sometimes, depending on load or
on which node handled it, is worse than one that always rejects: it teaches callers to retry.
