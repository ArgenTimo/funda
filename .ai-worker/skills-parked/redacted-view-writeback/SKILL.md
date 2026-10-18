---
name: redacted-view-writeback
description: >-
  A value redacted for display must never become the value written back: a partial update built on
  a masked view replaces the real secret with the mask. ACTIVATE when a write is constructed from
  something previously read for display. Triggers on "update the settings", "edit the credential"
  , "patch the config", "the value shows as stars". MUST NOT merge a masked field into an update
  — omit it, or fetch the real value, and never treat the mask as an unchanged value.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The bug, in three steps

1. Read a configuration for display. The secret comes back masked: `sk-ant-…` becomes `••••••••`.
2. Change one unrelated field.
3. Send the whole object back as the update.

The store now holds the literal string `••••••••` as the credential. The integration fails at the
next call, with an authentication error nobody connects to the settings change — and the real value
is gone, because the write overwrote it.

Worse variants exist. If the mask is a **prefix plus dots** the value looks plausible in a log. If
the write is partial and the field is optional, some code paths keep the old value and some do not,
so the failure is intermittent. And if anything else copied the object in between, the mask is now
in a second place.

## Why it keeps happening

The read path and the write path are usually written by different people at different times, and the
redaction lives in the read path — where it is obviously correct. Nothing in the write path knows
that one of its incoming fields is not a value but a picture of one.

The type system does not help either, because a mask is a string and so is a credential.

## The rule

**A view produced for display is not an input to a write.** Three ways to hold that, in order of how
well they hold:

1. **Different types.** A redacted view is not the same type as the writable record, so it cannot be
   passed where a write is expected. This is the version that cannot be got wrong later, because the
   compiler is the one enforcing it.
2. **Omit rather than mask.** The display object simply does not carry the field, and "absent" means
   "unchanged" in the update semantics. Nothing can be written back because nothing came back.
3. **A sentinel that is refused on write.** If a mask must be carried, it is a value the write path
   **rejects** with an error rather than storing. A guard on the boundary, not a convention.

What does not work is remembering.

## The sparse-update discipline

A partial update carries only the fields that changed. It is built from the **change**, not from a
copy of the object with one field edited — because that copy is the whole surface where a masked
value can slip in.

Concretely: send `{"name": "new"}`, not `{"name": "new", "api_key": "••••", "url": "…"}`. The second
form also has a race, which is the other reason to avoid it — it overwrites fields somebody else
changed between the read and the write.

## Where to look for it

Anywhere a value is shown safely and edited in the same flow: settings screens, credential
management, connection editors, `.env`-style config APIs, and anything with a "test connection"
button beside a masked field. Also check that the redaction happens at the **serialiser**, not at the
template — a mask applied only when rendering means the raw value is still on the object every other
consumer receives.
