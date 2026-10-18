---
name: git-invocation-safety
description: >-
  Calling git from code so a branch name, a ticket title or a path cannot become an argument or a
  command — no shell, explicit separators, refs by full name, a working directory passed rather
  than assumed. ACTIVATE before writing or reviewing code that runs git. Triggers on "run git",
  "checkout the branch", "git command". MUST NOT build a git command as a shell string, and MUST
  NOT interpolate untrusted text ahead of a `--` separator.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why git specifically

Two properties make it worse than an ordinary subprocess. Its arguments frequently come from
attacker-controlled places — branch names, tag names, ticket titles turned into slugs, paths from a
diff — and its own configuration is **inside the repository being operated on**, so a repository can
influence the behaviour of commands run against it.

## The rules

**Never through a shell.** Build an argument vector and execute it directly. No `sh -c`, no string
interpolation, no `shell=True`. A branch named `x; rm -rf /` is a valid branch name; through a shell
it is two commands, and there is no amount of quoting discipline that survives the next person to
edit the line.

**Everything untrusted goes after `--`.** A file called `-n`, a branch called `--upload-pack=...`:
without the separator git reads them as options. The separator is one token and it removes the entire
class.

**Refs by full name.** `refs/heads/main`, not `main`. A short name is resolved against a search order
that includes tags and remotes, so a tag named the same as a branch changes what the command means —
and a repository can create both.

**The working directory is passed, never assumed.** `git -C <dir>` or an explicit `cwd`, not a
process-wide `chdir`. Two concurrent operations in one process otherwise share one current directory,
and the failure is timing-dependent and reproduces on nobody's machine.

**Pass the operation the output shape it needs.** `-z` for anything path-shaped, `--porcelain` for
status, an explicit `--format`. Parsing human-readable git output is parsing a UI: it is localised,
it is quoted differently for unusual bytes, and it changes between versions.

**A long argument list goes through a file.** `--pathspec-from-file` with `--pathspec-file-nul` for a
large path set. A repository with fifty thousand untracked files otherwise exceeds the argument limit
and the command fails in a way that reads like a git problem.

## Repository-supplied configuration

`.gitattributes`, `.gitmodules` and hooks inside the checkout are part of the repository, and a
repository is untrusted content. Two consequences worth knowing before they surprise you:

- **git hooks in a clone can execute on ordinary operations.** Where the operation does not need
  them, disable them; where it does, that is a decision, not a default.
- **`insteadOf` and URL rewrites** can silently redirect a remote. If a check depends on which remote
  a fetch reached, the answer must come from the resolved URL rather than from the configured name.

## Isolating a snapshot

When code needs to inspect or capture state without disturbing what the executor is doing, point
`GIT_INDEX_FILE` at a temporary index. The staging area is shared, and a concurrent `git add` from
the session is the failure that surfaces as a snapshot with the wrong contents and no error.
