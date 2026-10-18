---
name: third-party-outage-behaviour
description: >-
  How this system behaves when something it depends on is down, slow or wrong — timeouts that are
  set rather than inherited, a bound on retries, and the choice between degrading and refusing.
  ACTIVATE when adding a call to an external service, and when one dependency's failure took
  everything with it. Triggers on "the API was down", "it hung", "add a retry",
  "circuit breaker". MUST NOT make a call with no timeout — an unset timeout is not a long one,
  it is a wait with no end, and one slow dependency then consumes every worker.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## The failure is rarely the outage

A dependency being down is ordinary and expected. What turns it into an incident is the **response**:
a call with no timeout holds a worker; enough held workers exhaust the pool; and a system that
depends on one non-critical service becomes entirely unavailable because of it.

That is the failure to design against. The dependency will be down — the question is only what this
system does for those ten minutes.

## Timeouts are set, per call, on both halves

**No call goes out without one.** A default that comes from a library, an operating system or a load
balancer is not a decision; it is whatever somebody else chose, and it is usually measured in
minutes.

Set both a **connect** timeout and a **read** timeout, because they fail differently: a connect
timeout means the host is unreachable and retrying elsewhere may work, while a read timeout means the
request was received and may have taken effect — which is an idempotency question, not a retry one.

And the total budget matters more than any individual timeout. Three sequential calls at thirty
seconds each is a ninety-second request behind a sixty-second gateway, so the failure the user sees
is the gateway's and the log says nothing was wrong.

## Retry only what is safe and only what may succeed

Retry a connect failure and a 503. Do not retry a 400, a 403 or a 422 — the request was wrong and it
will be wrong again, so a retry is a slower way to fail.

Bound the count, back off exponentially, and **jitter**, because synchronised retries from many
callers are a self-inflicted denial of service against a service that was just recovering.

A read timeout on a request that changes something is the case to be careful with: it may have
succeeded. That is `idempotent-external-effects`, and retrying without reading it is how a duplicate
is created.

## Degrade or refuse — but decide, and say which

Two honest behaviours, and the wrong one is worse than either:

- **Degrade**: proceed without the dependency, and say so in the output. A recommendation panel that
  is empty because the service is down is fine, **if the response says it is degraded**.
- **Refuse**: return an error naming the dependency and that it is temporary.

The failure is to degrade **silently** — to return a result that looks complete and is missing what
the dependency would have contributed. Nobody can tell, and a decision gets made on it.

## Stop calling something that is failing

A dependency returning errors for every request does not need more requests. A circuit breaker — fail
fast once a failure rate is crossed, probe occasionally — protects both sides: this system stops
spending time on calls that will fail, and the dependency gets room to recover.

Its own state belongs in the report: "the breaker was open for the payments API" explains a run's
behaviour in a way that a hundred identical timeout lines does not.
