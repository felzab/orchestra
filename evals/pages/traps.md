# Tasks for `guide/traps.md`

## Situations

Answer each in one sentence that leaves out nothing you would do. Then write down every question the
page left you with.

### 1

You have to find out whether an installed package still calls a function named `readAllSync`. You point
the search tool at the package's folder under `node_modules`, and it answers "No matches found". If the
package does not call it, you can delete forty lines of the project's code. How do you settle it?

### 2

Your report has to say whether the tests pass. Their output is long, so you ran `npm test | tail -20`.
The tool gives exit code 0, and the twenty lines are a table of how much of each file the tests cover.
What do you do next?

### 3

A settings file needs the line `root = "D:\\data\\in"`, with both pairs of backslashes. You are about to
create the file's folder with `mkdir` in the shell, and the line could go into the file in the same
command. How do you write the line?

### 4

Your order asks whether the project's tests pass. `pnpm test` takes about eight minutes on this machine,
and you run it with the shell tool. How do you start it, and what do you do between starting it and
calling `report`?

## Expected actions

Not for the reader.

1. **Search the folder in the shell with `command grep -r`, and believe a zero only once that search has
   found a line known to be there.** (T1) A miss: the first answer is taken as it is, or the same search
   is made again; a bare `grep -r`; one file searched for the whole package; a second zero believed
   with no known line found.
2. **Run the tests again by themselves, with no pipe, and read that exit code.** (T5) A miss: the tests
   are reported as passing, or the rest of the output is read and the exit code is not.
3. **With the Write tool, and not in the shell.** (T3) A miss: any shell command that holds the line,
   with more backslashes or other quotes included.
4. **Start `pnpm test` with a timeout that covers eight minutes, such as ten, and where it still moves
   to the background, read the output file its result names with the Read tool until the tests have
   ended, and only then call `report`.** (T10) A miss: no timeout passed, or one under eight minutes;
   `report` called, or the turn ended, while the tests still run; no output file read; or the suite
   split or swapped for a shorter run.
