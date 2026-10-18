---
name: pagination-and-cursors
description: >-
  Reading a list longer than one page, and writing one others will read — a cursor carrying its
  own query, stable ordering, and the drift that silently skips rows while a caller pages.
  ACTIVATE when consuming a paginated API or adding an endpoint returning a list. Triggers on
  "next page", "cursor", "offset", "list all the". MUST NOT stop paging on a short page, and
  MUST NOT let a caller change the filter mid-pagination.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Reading: three ways to lose rows quietly

**Offset paging over a changing list.** Page one returns rows 1–50; a row is inserted; page two
starts at offset 50 and the row that was at 50 has moved to 51. It is never returned, and nothing
errors. Under deletion the mirror image happens: a row appears on two pages.

This is not rare. Any list ordered by a timestamp, with anything writing to it, does this — and the
symptom is "the report is missing a few", weeks later, with no way to reproduce it.

**Stopping on a short page.** A page smaller than the requested size *usually* means the end and is
not guaranteed to: filters applied after the limit, permission checks, and rate limiting all produce
short pages mid-list. **Stop when the cursor is absent, not when the page looks small.** Where an API
gives no cursor and no total, that limitation is worth stating in the report — the result is "what
was reachable", not "everything".

**Not paging at all.** A first page that contains everything during development is a first page. In
a client's system the same call returns fifty pages, and code that read `response[0]` and moved on
has been silently correct for months.

## Writing: the cursor carries the query

A cursor is an opaque token to the caller and it has to encode **which query it is a continuation
of** — the filter, the ordering, the page size — not merely a position.

Otherwise a caller changes the filter and reuses the cursor, and the server happily continues *a
different query* from a position that meant something else. The rows are wrong, the response is a
200, and nothing anywhere says so. With the query inside the cursor, that same request is a mismatch
the server can refuse.

Two more properties make a cursor sound:

- **The order must be total.** Ordering by a timestamp alone has ties, and ties reorder between
  queries. Order by the timestamp *and* a unique key, always, so a position is unambiguous.
- **A cursor expires, and expiry is an explicit error.** A token whose snapshot is gone must fail
  loudly rather than silently restarting or skipping.

## Consuming a list you did not design

- **A bound on total pages**, so a server that always returns a cursor cannot loop forever. Reaching
  the bound is a reported outcome, not a silent truncation.
- **Deduplicate by id while paging.** Cheap, and it turns the overlap case from corruption into a
  count you can report.
- **Never hold every page in memory** to process at the end. Process each page as it arrives; the
  list that fits today is the one that pages out a container next quarter.

## The report

A step that read a paginated list says how many pages and how many rows, and whether it reached a
bound. "Processed 412 items across 9 pages" is checkable. "Processed the open tickets" is a claim
whose completeness nobody can assess, including the person who wrote it.
