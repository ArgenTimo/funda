---
name: egress-policy
description: >-
  Which hosts this project's work may reach, expressed as data, enforced outside the process,
  failing closed — and the rule that a project may narrow the list and never widen it. ACTIVATE
  before adding a call to an external service, and when a step fails with a connection error.
  Triggers on "call the API", "fetch from", "connection refused", "add the host". MUST NOT
  treat an application-level check as the enforcement: an allowlist inside the process is defeated
  by the process.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why egress and not ingress

Everyone guards what comes in. What goes **out** is how data leaves, and in a service that holds many
clients' code and credentials in one deployment, an unbounded outbound connection is the difference
between a bug and a breach.

It is also the control that costs least. An executor working on a ticket needs a small, nameable set
of hosts: the code host, the tracker, the model provider, the package registry. Everything else is
absence rather than restriction.

## Where the boundary lives

**Outside the process.** A proxy the container must use, a network namespace with no default route, a
firewall rule. Not a check in the code, because the code is the thing being constrained: a library
that opens its own socket, a subprocess, a dependency's post-install script — none of them consult
your allowlist, and the one that matters is the one you did not write.

The application-level check is still worth having, for the same reason a command allowlist is: it
catches the accident and it makes intent legible. It is simply not the boundary, and the document
that claims the property has to name the proxy rather than the check.

## Fail closed, and say so audibly

The default is deny. A host not on the list is refused, and the refusal is **legible**: an error that
names the host and says it was policy, not a connection failure.

That distinction saves hours. A blocked host that looks like a timeout sends somebody debugging DNS,
retries, and the remote service's status page. A refusal that says *"host not in the egress
allowlist"* is a one-line fix by whoever can make it.

## Host is not enough on its own

A rule of `host` alone permits every path and every method on that host. Where the protocol allows,
narrow further — a method and a path prefix — so "may read the repository" is not also "may delete
it". The granularity that matters is the one where the same host serves both a read and a write API,
which is most of them.

## Narrowing, never widening

A project may need **fewer** hosts than the deployment permits. It may never need one the deployment
did not list — that request is a change to the deployment, made by a person who can weigh it.

A layered configuration where the lower layer can add hosts is not a ceiling; it is a suggestion with
extra steps, and in a multi-tenant deployment it is the mechanism by which one project reaches
another's systems.

## Two failures worth checking for by hand

**A domain pattern that means less than it looks.** Many matchers treat a leading dot as "this domain
and its subdomains" and a bare name as an exact host — so `example.com` without the dot does not
match `api.example.com`, and the call fails in a way that reads like a bug in the caller. Whichever
convention your proxy uses, there should be a test that the host you actually call is matched.

**A list that has never been tested against a denial.** Every allowlist is verified by the requests
that succeed, which proves the allow half. Nothing proves the deny half until somebody tries a host
that should be refused, and a rule that fails open has looked identical to a working one all along.
