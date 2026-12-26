# Traps that give no error

**T1 · An empty search result.** A search that honours the ignore file skips installed packages and
build output without saying so. Search those with `command grep -r` in the shell, since a plain `grep`
there can be that same search, or name the one file. A package that pnpm linked needs its own folder
named, with `/` behind. Believe a zero only once the same search has found a line you know is there.

**T5 · A check behind a pipe.** The exit code is the last command's, so `| tail` turns a failure into
a success. Run a check by itself, and send a long output to a file, which keeps the exit code. Then read
back only the lines you need, since each later step pays for them again. The shell tool shows no exit
code 1 of `test`, `grep`, `rg` and `diff`, so a failed one looks passed: put `|| exit 1` behind such a
check.

**T3 · Backslashes in a shell command.** One of two can vanish. Write such text with the Write tool and
pass the file.

**T6 · Git Bash on Windows.** An argument that opens with `/` is rewritten as a path; put
`MSYS_NO_PATHCONV=1` before the command, and write every real path in it as `C:/...`. A program's text
output can end its lines with a carriage return: take it off before you compare one. It hands no `TZ` on to a
program: set the time zone in PowerShell, or in the script that starts it.

**T11 · The graphics card.** A fault of its driver can bring down the whole computer, so start a
browser that draws a picture with `--disable-gpu`.

**T10 · A long command.** Let no call, a `sleep` too, wait over four minutes: after five your whole
conversation is paid for anew. Pass a timeout of at most four minutes, at which a command can move to
the background, in some agents sooner, and start one that can take longer with `run_in_background`. One
that an agent in the foreground started stops when that agent's run ends. Have it write its own end into
a file in your tree, or in the session's scratchpad where you have none, run with the Bash tool:
`<command> > <file> 2>&1; echo "exit $?" >> <file>`. Do the rest of your order, then read the file's end
with the Read tool until its last line `exit <code>` stands, with `sleep 100` between two looks. Take the
result from that line, since the tool's exit code is that of `echo`, and only then call `report`. Delete
such a file from your tree before you report: a tree with a file in no commit does not land.
