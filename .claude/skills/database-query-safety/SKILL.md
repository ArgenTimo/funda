---
name: database-query-safety
description: >-
  A query that is correct and unusable — the loop that issues one query per row, the filter with
  no index, the migration that locks a table, the transaction held open across a network call.
  ACTIVATE when adding or changing a query, and when something is slow only in production.
  Triggers on "the page is slow", "add a query", "N+1", "it times out". MUST NOT judge a query
  by its behaviour on a development dataset — a table with fifty rows has no query plan worth
  reading, and every one of these is invisible until the data is real.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why development tells you nothing

Every failure here is a function of **data volume**, and a development database has none. A full
table scan over fifty rows is instant; over fifty million it is an outage. The query is identical,
the test passes, and nothing in the diff looks wrong.

So the check is not "did it work". It is **"what will the database do with this, and at what size"** —
which is a question with a mechanical answer: read the plan.

## The four that account for most of it

**The query in a loop.** Fetch a list, then one query per item — the N+1. It appears as a `for` over
records with an attribute access inside, and in an ORM the attribute access is a query that does not
look like one. The symptom is latency proportional to result size, which is invisible when the result
is small.

**A filter with no index.** A `WHERE`, a `JOIN` or an `ORDER BY` on an unindexed column. Also: an
index that exists but cannot be used, because the column is wrapped in a function, the types differ,
or a leading wildcard makes it unsearchable.

**A transaction held open across something slow.** An HTTP call, a file write, or user input inside a
transaction holds locks for that whole duration. Under concurrency this is where a deadlock comes
from, and the deadlock's error names two queries that are both innocent.

**Unbounded results.** `SELECT` with no `LIMIT` on a table that grows. It works until the day it
returns everything, and then it is a memory failure rather than a database one.

## Read the plan, and read it against real volume

`EXPLAIN` (or the equivalent) is the mechanical answer, and it costs a minute. A sequential scan on a
large table, a nested loop over many rows, a sort that spills to disk — each is visible before the
code ships.

Where the development dataset is too small for the plan to mean anything, say so in the report: *the
plan was read against a dataset of N rows and may not represent production.* That is a real
limitation and it is better stated than assumed away.

## An index is not free

Every index is written on every insert and update, and takes space. An index added for one query that
runs monthly is paid for on every write forever. And an index on a column with few distinct values
usually will not be used at all.

Adding one to a large table is also a migration that can lock. Most databases offer a concurrent
form; that form is the default rather than the optimisation, and where it is unavailable the lock is
a decision with a maintenance window.

## Interpolation is a defect regardless of the source

A value put into SQL by string formatting is an injection, and "it comes from our own database" is
not a defence — a value stored earlier from a ticket, a filename or a model's output is still
attacker-controlled.

Parameterise. Where the varying part is an identifier rather than a value — a table or column name,
a sort direction — parameterisation does not apply, and the value must come from a **closed list in
the code** rather than from the request.
