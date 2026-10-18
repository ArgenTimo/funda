---
name: backwards-compatible-change
description: >-
  Changing a contract something you cannot update depends on, by expanding before contracting so
  old and new coexist while both run. ACTIVATE before removing or renaming a field, a column, an
  endpoint or an enum value. Triggers on "rename the column", "remove the field",
  "change the response", "drop the old". MUST NOT change a shape and its consumers in one step
  when both versions run at once — a rolling deploy means old code reads new data.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Both versions run at once, and that is the whole point

A deploy is not atomic. For minutes — sometimes hours, sometimes indefinitely if a rollback happens
— the old code and the new code are both live, against **one** database and **one** message queue.

So the question is never "does the new code work with the new schema". It is:

> **Does the old code still work with the new schema, and the new code with the old data?**

Both directions, because a rollback runs the old code against data the new code already wrote.

## Expand, migrate, contract — and the third step is a separate release

**Expand.** Add the new thing. Nothing reads it yet. The old code does not know it exists, which is
what makes this step safe.

**Migrate.** Write both. Backfill the old rows. Move readers to the new thing, one at a time. This
step is where the time goes and where it must be allowed to.

**Contract.** Remove the old thing — **only after nothing reads it, and after a rollback would no
longer want it**. This is a separate release, and usually a separate week.

The temptation is to do all three in one commit because they are one idea. That commit is the one
that cannot be rolled back.

## The moves that look small and are not

| Looks like | Actually |
|---|---|
| renaming a column | dropping one and adding one, atomically, while old code selects the old name |
| making a nullable column `NOT NULL` | every writer must already be writing it, including the one you forgot |
| removing an enum value | old rows still hold it, and old code still sends it |
| tightening validation | data that was accepted yesterday now fails, and it is already stored |
| changing a default | existing rows keep the old one, so two behaviours coexist forever |
| adding a required request field | every caller you do not control breaks at once |

## What a consumer may rely on

A consumer must tolerate a field it does not know — so **adding** one is safe, and a client that
rejects unknown fields has made every future change breaking.

A consumer may not be assumed to tolerate a missing field, a changed type, a narrowed range, or a
new enum value it has no branch for. Adding an enum value is a breaking change for any consumer that
switches exhaustively, which is the well-written ones.

## Migrations that lock

A migration that rewrites a large table holds a lock while it does, and every query behind it waits.
On a small table nothing is noticed; on a production table it is an outage caused by a change that
was correct.

Where the database offers a concurrent form — building an index without blocking writes, adding a
column without a rewrite — that form is the default rather than the optimisation. And a migration
that cannot be made non-blocking is a **decision**, with a maintenance window, not something to
discover during a deploy.

## Say what the rollback does

A pull request that changes a contract states what happens if it is reverted after being live for an
hour. If the answer is that new-format data becomes unreadable, then the change is not revertible,
and that is worth knowing **before** it is deployed rather than while it is being rolled back.
