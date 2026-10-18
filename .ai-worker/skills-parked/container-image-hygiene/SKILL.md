---
name: container-image-hygiene
description: >-
  Building an image that is reproducible, small and not running as root — pinned bases, a build
  stage separate from the runtime, and the fact that a secret in any layer is in the image even if
  a later layer deletes it. ACTIVATE when writing or changing a Dockerfile or a build definition.
  Triggers on "the Dockerfile", "build the image", "add to the container". MUST NOT put a
  credential in a build argument or an intermediate layer — layers are additive, so deleting a
  file in a later one leaves it readable in the image.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## A layer is never deleted

```dockerfile
COPY secrets.json .
RUN use-it && rm secrets.json      # still in the image
```

Layers are additive. `rm` in a later layer hides the file from the final filesystem and leaves it in
the layer that added it, readable by anyone who pulls the image. The same is true of a build argument
containing a token — it is in the build history.

Use the build system's secret mechanism, which mounts a value for one step without recording it, or
fetch the value at runtime from the environment the container was given.

## Pin the base, and pin it by digest where it matters

`FROM node:20` is a moving target: it resolves differently next month, and the image that built
today is not the one that builds tomorrow. That is a reproducibility failure and a supply-chain one
at once — the tag can be repointed by somebody else.

A version tag is the minimum; a digest is the real pin. Renewing a digest is a deliberate change in a
diff, which is the point.

## Two stages, because the build tools are not the runtime

A compiler, a package manager's cache, headers and test dependencies belong to the build, not to the
thing that runs in production. A multi-stage build copies only the artefact forward.

This is not only about size, though the size difference is usually large. **Every tool in the runtime
image is a tool available to whoever gets a shell in it** — a compiler, `curl` and a package manager
are what turn a limited foothold into a general one.

## Do not run as root

Create a user and switch to it. The default is root, and a container process running as root that
escapes its boundary is root on what it escaped to.

The related one: a read-only root filesystem, with writable mounts only where the process genuinely
writes. Most services write to one directory and could have the rest immutable.

## Order layers by how often they change

Dependencies before source. `COPY package.json` then install, then `COPY .` — so a source change does
not reinstall every dependency. This is a build-time cost only, but it is paid on every commit by
everybody, which adds up faster than it looks.

## What must not be in the image

The `.git` directory, which carries the whole history including anything ever committed. Test
fixtures. Documentation. `.env` files. A `.dockerignore` is the mechanism, and it is the file nobody
writes — without it, `COPY . .` copies exactly what you would never send.

## The healthcheck and the signal

A container with no healthcheck is one an orchestrator believes is healthy while it deadlocks. And a
process that ignores `SIGTERM` is killed after the grace period, mid-request, on every deploy — which
presents as intermittent errors nobody can reproduce, correlated with nothing except deployment
times.
