---
name: encoding-and-normalisation
description: >-
  Text that is not ASCII, and the failures it produces in code tested only with ASCII — a length
  that is not a length, two identical-looking strings that compare unequal, a byte-truncation that
  stores something which is not text. ACTIVATE when handling names, user input, filenames or
  anything from an external system. Triggers on "the name looks the same but does not match",
  "encoding error", "truncated in the middle". MUST NOT slice text by byte offset or assume one
  character is one unit.
metadata:
  scope: project
  author: ai-worker
user-invocable: true
disable-model-invocation: false
---

## Why this is not somebody else's problem

The harness works in client repositories, with client tickets, client names and client data. The
first non-ASCII value is not an edge case — it is the second customer. And these failures are quiet:
a comparison that returns false, a name that displays with a replacement character, a field that was
truncated.

## Length is not one thing

For "é" there are at least three answers: bytes, code points, and what a person would call one
character. For an emoji with a modifier, or a script that uses combining marks, they differ a lot.

So a limit — a column width, a truncation, a validation — has to say which it counts, and the answer
depends on the purpose:

- **a database column** is usually bytes;
- **a display width** is grapheme clusters;
- **a "maximum 50 characters" rule** almost always means what a person would count.

The failure that matters most: **truncating by bytes cuts a multi-byte sequence in half**, producing
a value that is not valid text. It is then stored, and the error appears later in whatever reads it —
far from the code that made it.

## Two strings that look identical and are not

"é" can be one code point or two — "e" plus a combining accent. They render identically and compare
unequal. Every comparison, deduplication, index lookup and cache key involving arbitrary text is
affected.

**Normalise at the boundary**, once, when the value enters the system, and store the normalised form.
Normalising at comparison time means every comparison site has to remember, and one will not.

Case is a second trap: uppercasing is language-dependent, and "İ" lowercases differently in Turkish
than elsewhere. For a case-insensitive comparison use the language's **case-folding** operation, not
lowercase.

## Filenames are their own hazard

Some filesystems normalise a name on write, so what is read back is not the string that was written —
and a lookup by the original string fails on a file that exists. Where a name is a key, store the key
separately rather than deriving it from the path.

Also: a filename can contain a newline, a quote, a leading dash, or a byte sequence that is not valid
text. This is where the encoding class meets the shell-injection class, and both are avoided the same
way — never build a command as a string, and pass paths after a `--`.

## Declare the encoding, always

Every read and write of text says its encoding explicitly. The default depends on the platform, the
locale and the environment the process was started with, and the difference between a container's
POSIX locale and a laptop's UTF-8 is where "it works locally" comes from.

An unspecified encoding is not "UTF-8 in practice"; it is "whatever the machine says", and the
machine that runs the deploy is not the one that ran the test.

## The one test that catches most of it

Put a non-ASCII value in the fixtures — an accented name, a combining sequence, a non-Latin script —
and let it flow through the whole path: parse, store, query, serialise, display. Almost every bug in
this family is caught by that single value, and almost every suite uses `foo` and `test`.
