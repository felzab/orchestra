# Traps that give no error

**T1 · An empty search result.** A search that honours the ignore file skips installed packages and
build output without saying so. Search those with `command grep -r` in the shell, since a plain `grep`
there can be that same search, or name the one file, and believe a zero only once the same search has
found a line you know exists in that folder.

**T5 · A check behind a pipe.** The exit code is the last command's, so `| tail` turns a failure into
a success. Run a check by itself, and send a long output to a file, which keeps the exit code.

**T3 · Backslashes in a shell command.** One of two can vanish. Write such text with the Write tool and
pass the file.

**T6 · Git Bash on Windows.** An argument that opens with `/` is rewritten as a path; put
`MSYS_NO_PATHCONV=1` before the command. A program's text output can end its lines with a carriage
return: take it off before you compare one.
