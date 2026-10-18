#!/usr/bin/env bash
#
# cmdtext.sh — reading a Bash tool call as a command rather than as text.
#
# A hook receives one string containing everything: the command, its arguments, and whatever those
# arguments carry — a pull-request body, a commit message, a ticket comment. Grepping that string
# for a forbidden verb finds the verb in the prose too, so the guard fires on a change that merely
# *describes* it. That happened three times in one session: a `gh pr create` whose body explained
# why the guard blocks a merge, a commit message explaining that a bad guard teaches people to skip
# hooks, and a ticket comment quoting the command it had been blocked by.
#
# It fails closed, so it is not a hole. It is worse in a slower way: a guard that cannot be
# described is one people phrase around, and phrasing around a guard is one habit from routing
# around it. `.claude/settings.README.md` exists to describe these hooks and cannot be written
# through a heredoc while they read heredocs as commands.
#
# Two functions, and the reason there are two is that neither is safe alone.
#
#   cmd_code    — the command with heredoc BODIES removed. The line carrying `<<'EOF'` stays,
#                 because that line is a real command; the document it introduces is data.
#   cmd_is_shell — true when the string invokes a shell or a runner that takes code as an argument.
#                 A caller must fall back to matching the whole string when this is true, because
#                 `bash -c "gh pr merge 1"` is a merge no boundary rule would see.
#
# Quoted spans are deliberately NOT stripped. Stripping them would also hide `--body "$(...)"` and
# every escaping mistake becomes a false negative, and a false negative here is the failure this
# whole file exists to avoid. Requiring a statement boundary is enough: inside `--body "... gh pr
# merge ..."` the verb follows a plain space, and after `;` or `&&` or a newline it does not.

#: A statement boundary, for ERE. Start of a line, or just after a separator — NOT after a space,
#: which is the whole distinction between a command and a word in a sentence.
CMD_START='(^|[;&|][[:space:]]*)'

#: Shells and runners that take code as an argument. When one of these is present the caller must
#: match the raw string: the argument IS a command, wherever it sits.
CMD_SHELL_WORDS='(bash|sh|zsh|ksh|dash|eval|xargs|env)'

cmd_code() {
  # Prints $1 with the body of every heredoc removed.
  awk '
    BEGIN { delim = "" }
    {
      if (delim != "") {                       # inside a document: drop the line
        line = $0
        sub(/^[[:space:]]+/, "", line)         # <<- allows the terminator to be indented
        if (line == delim) { delim = "" }
        next
      }
      if (match($0, /<<-?[[:space:]]*("[^"]+"|'"'"'[^'"'"']+'"'"'|[A-Za-z_][A-Za-z0-9_]*)/)) {
        d = substr($0, RSTART, RLENGTH)
        sub(/^<<-?[[:space:]]*/, "", d)
        gsub(/["'"'"']/, "", d)
        delim = d
      }
      print                                    # the line that OPENS a heredoc is still a command
    }
  ' <<< "$1"
}

cmd_is_shell() {
  # True when $1 invokes something that takes code as an argument.
  printf '%s' "$1" | grep -Eq "(^|[;&|[:space:]])${CMD_SHELL_WORDS}([[:space:]]|$)"
}

cmd_matches() {
  # cmd_matches <command-string> <ere-without-anchor>
  #
  # True when the pattern appears as a command: at a statement boundary, outside any heredoc body.
  # Falls back to the raw string when a shell is being invoked, because then there is no boundary
  # rule that means anything — which is the conservative direction on purpose.
  local cmd="$1" pattern="$2"
  if cmd_is_shell "$cmd"; then
    printf '%s' "$cmd" | grep -Eq -- "$pattern"
    return $?
  fi
  cmd_code "$cmd" | grep -Eq -- "${CMD_START}${pattern}"
}

cmd_flag_matches() {
  # cmd_flag_matches <command-string> <ere>
  #
  # For a FLAG rather than a verb. A flag is an argument, so no statement boundary applies to it —
  # the only thing removed here is what a heredoc carries, which is where a commit message lives.
  #
  # Known and deliberate limitation: `git commit -m "do not use --no-verify"` still blocks. That
  # would need quoted spans stripped, and stripping them turns every escaping mistake into a false
  # negative on a guard whose whole value is failing closed. Writing the message through a heredoc
  # is the way to say it, and that now works — which is what this was for.
  local cmd="$1" pattern="$2"
  if cmd_is_shell "$cmd"; then
    printf '%s' "$cmd" | grep -Eq -- "$pattern"
    return $?
  fi
  cmd_code "$cmd" | grep -Eq -- "$pattern"
}
