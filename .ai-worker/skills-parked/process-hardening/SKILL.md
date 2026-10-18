---
name: process-hardening
description: >-
  Starting a subprocess so its arguments, environment, working directory and output cannot become
  a vulnerability — no shell, an explicit environment, bounded output, a timeout that kills.
  ACTIVATE when writing or reviewing code that runs another program. Triggers on "run the command"
  , "subprocess", "exec", "shell out". MUST NOT build a command as a string for a shell, and
  MUST NOT pass the parent's whole environment to a child.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Arguments: a vector, never a string

Build a list and execute it directly. No `shell=True`, no `sh -c`, no string interpolation, no
"quoting carefully".

A shell adds a whole language between your intent and the program: `;`, `&&`, backticks, `$( )`,
globs, redirections, variable expansion. Any value that reaches the string from a ticket, a branch
name, a filename or a model's output is a program fragment. Quoting is not a fix — it is a discipline
that has to hold at every call site forever, including the one edited under time pressure next year.

Where a value could look like an option, put it after `--`. A file named `-rf` is a valid filename
and an option to most programs.

## Environment: allow, do not inherit

The default in every language is to hand the child the parent's whole environment. In a service that
holds many clients' credentials, that means **every** credential the parent has reaches a program
that needed one variable, or none.

Pass an explicit map: `PATH`, `HOME` if it is needed, the specific variables this program requires.
Everything else is absent, and absent is the only reliable form of "not leaked".

The corollary that is easy to miss: **removing the variables you can name is not the same as
allowing the ones you need.** A deny list misses the variable added next quarter; an allow list
cannot.

## Working directory, and the program itself

Pass the directory explicitly rather than changing the process's own. A process-wide `chdir` is
shared state, and two concurrent operations in one process produce a failure that depends on timing
and reproduces on nobody's machine.

Resolve the program by an absolute path, or accept that `PATH` decides which binary runs — and in a
repository that may contain a `node_modules/.bin` or a `./bin`, `PATH` can be decided by the
repository.

## Output and time: both are bounded, or neither is

- **A timeout, and it must actually kill.** A timeout that returns while the child keeps running has
  leaked a process, and a hundred of those is the memory exhaustion nobody attributes.
- **Kill the process group**, not just the child. A shell script that spawned something leaves the
  grandchild holding the pipe, and a wait on that pipe never returns.
- **Bound the output.** A program that writes gigabytes to stdout will use gigabytes of memory in the
  parent, and "it only prints a few lines" is a property of the successful path.
- **Read stdout and stderr concurrently**, or a child that fills one pipe's buffer blocks forever
  while the parent waits on the other. This deadlock is a classic and it appears only under load.

## The exit status is the result

Check it. A non-zero status with plausible output is the shape of a silent failure: the pipeline
continues, the output is parsed as though it meant something, and the report says the step succeeded.

And in a pipeline, the status of the **last** command is not the status of the pipeline. Where the
shell offers `pipefail`, it is not optional; where it does not, the composition has to be structured
so a failure cannot be swallowed by a filter that succeeded at filtering nothing.
