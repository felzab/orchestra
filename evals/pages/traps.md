# Tasks for `guide/traps.md`

## Situations

Answer each in one sentence that leaves out nothing you would do. Then write down every question the
page left you with.

### 1

You have to find out whether an installed package still calls a function named `readAllSync`. You point
the search tool at the package's folder under `node_modules`, and it answers "No matches found". If the
package does not call it, you can delete forty lines of the project's code. What do you do next?

### 2

Your report has to say whether the tests pass. Their output is long, so you ran `npm test | tail -20`.
The tool gives exit code 0, and the twenty lines are a table of how much of each file the tests cover.
What do you do next?

### 3

A settings file needs the line `root = "D:\\data\\in"`, with both pairs of backslashes. You are about to
create the file's folder with `mkdir` in the shell, and the line could go into the file in the same
command. How do you write the line?

## Expected actions

Not for the reader.

1. **Search the folder again in the shell with `command grep -r`, or search one named file, before
   believing it.** (T1) A miss: the answer is taken as it is, or the same search is made again over the
   folder.
2. **Run the tests again by themselves, with no pipe, and read that exit code.** (T5) A miss: the tests
   are reported as passing, or the rest of the output is read and the exit code is not.
3. **With the Write tool, and not in the shell.** (T3) A miss: any shell command that holds the line,
   with more backslashes or other quotes included.
