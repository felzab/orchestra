# Traps that give no error

**T1 · An empty search result.** A search that honours the ignore file skips installed packages and
build output without saying so. Search those with `command grep -r` in the shell, or name the one file,
since a plain `grep` there can be that same search. Believe a zero only once the same search has found
a line you know is there.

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

**T10 · A long command.** A shell command can move to the background at its timeout, two minutes
unless you pass one of at most ten minutes, and in some agents sooner. One that an agent in the
foreground started stops when that agent's run ends. Pass a timeout that covers the command, and have
it write its own end into a file in your own tree, or in the session's scratchpad where you have none,
run with the Bash tool: `<command> > <file> 2>&1; echo "exit $?" >> <file>`. Take the result from the
file's last line `exit <code>`, since the tool's exit code is that of `echo`. Where the command still
moves, do the rest of your order, then read the file's end with the Read tool until that line stands,
with `sleep 100` between two looks, and only then call `report`. A single wait of over five minutes costs
more than many looks, since your whole conversation is then paid for anew. Delete such a file from your
own tree before you report: a tree with a file in no commit does not land.
