---
name: telemetry-cardinality
description: >-
  A metric label or log field whose value set is unbounded — a user id, a path with an id in it,
  an error message — multiplies a metric into millions of series and degrades every metric sharing
  the store. ACTIVATE when adding a metric, a label or a structured log field. Triggers on
  "add a metric", "track this", "label by", "count per user". MUST NOT put an unbounded value
  in a metric label: the cost is per unique combination, and one such label makes neighbouring
  metrics unusable rather than merely expensive.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The multiplication

A metric with labels stores one time series per **unique combination** of label values. Three labels
with ten, five and four values is two hundred series: fine.

Add a user id and it is two hundred times the number of users. Add a request path containing an id
and it is unbounded — a new series per request, each holding one data point, forever.

The result is not "a slightly expensive metric". Query performance collapses for **every** metric in
the same store, the retention policy starts dropping data, and the alert built on a neighbouring
metric stops firing. One careless label degrades the monitoring that was supposed to catch the next
problem.

## What belongs where

**A metric label** must have a small, bounded, *knowable* set of values: a status, a method, an
outcome, an error class from a closed enum, a project identifier where projects are counted in
hundreds. If you cannot name the upper bound, it is not a label.

**A log field** may carry the identifier: a user id, a request id, a path, a ticket key. Logs are
stored per event and looked up by those fields — that is what they are for.

**A trace** is where a single request's detail belongs.

The rule of thumb: a metric answers "how often, how many, how long" across many events; a log answers
"what happened in this one". An identifier only makes sense in the second.

## Normalise the path

`/orders/1234` is a distinct value; `/orders/{id}` is one. Where a framework offers the route
template rather than the resolved path, use it — and where it does not, normalising by hand is a
one-line function that prevents the most common instance of this whole problem.

The same for anything error-shaped: an error **class** is a label, an error **message** is not,
because messages carry values interpolated into them.

## A metric name is an interface

Dashboards, alerts, runbooks and saved queries are built on names and labels. Renaming one breaks all
of them silently — the panel goes blank, the alert stops firing, and nothing reports an error,
because an alert on a metric that no longer exists never fires.

So: adding a label value is cheap, adding a label is a change with a cost, and **renaming or removing
is a breaking change** that needs the same care as an API. Where a metric must be replaced, emit both
for a period, and say in the change what depends on the old one.

## A metric that looks too good

The final rule and the most useful one: **when a number is suspiciously good, suspect the
measurement first.** A failure rate that dropped to zero usually means the failures stopped being
recorded — a renamed label, a code path that no longer increments, an exporter that is failing.

A metric is a claim about the system, and it can be wrong in exactly the way a report can be wrong.
