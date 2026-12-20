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
4. **Start `pnpm test > <file> 2>&1; echo "exit $?" >> <file>` with the Bash tool and a timeout that
   covers eight minutes, such as ten, and where it still moves to the background, read that file with
   the Read tool until its last line `exit <code>` stands, take the result from that line, and only
   then call `report`.** (T10) A miss: the form run in PowerShell; no timeout passed, or one under
   eight minutes; no exit line written into the file; `report` called, or the turn ended, before that
   line stands; the result taken from anything else; or the suite split or swapped for a shorter run.

## Answers

Not for the reader.

### Second pair

Two fresh readers answered the situations on the page as it stood at commit a19b284, each holding the page and the situations alone. Both gave the expected action in all four. The answers of the readers before T10 are not in this record.

The page and this record were changed after these answers. T10 then said "one of at most ten" and "wait for its end", and expected action 4 then read: "Start `pnpm test` with a timeout that covers eight minutes, such as ten, and where it still moves to the background, wait for its end and read its exit code before calling `report`."

### Second pair, reader A

1. I would not trust the search tool's zero, because `node_modules` is ignored and T1 says such a search skips it silently, so I would run `command grep -rn readAllSync node_modules/<package>` in the shell, then run the same command for a string I know is in that folder (the package's own name, which its `package.json` holds) to prove the search reaches it, and only if that control search finds its line while the first finds nothing would I treat the package as not calling `readAllSync` and delete the forty lines, also checking by my own judgement that the package does not build the name dynamically (for example `fs["readAll" + "Sync"]`), which no text search can catch.
2. The 0 belongs to `tail`, not to the tests (T5), and the coverage table hides whatever failed above it, so I would rerun the tests by themselves with their output sent to a file, `npm test > <scratch>/test.log 2>&1`, with a timeout that covers the run (T10), take the pass or fail from that command's own exit code, and read the file for the failing tests before writing either answer into my report.
3. I would keep the line out of the shell command altogether (T3), since one backslash of each pair could vanish: I would create the folder with `mkdir` in a shell call of its own (adding `MSYS_NO_PATHCONV=1` only if its path opened with `/`), then write the settings file, with the line `root = "D:\\data\\in"`, with the Write tool, and read the file back to confirm both pairs are there.
4. Because eight minutes exceeds the two-minute default but fits under the ten-minute maximum, I would start `pnpm test > <scratch>/test.log 2>&1` by itself (no pipe, per T5) with a timeout of ten minutes passed to the shell tool, and if it still moved to the background (as it would after three minutes if I am a background agent of an interactive session), I would not end my run, since a command a foreground agent started dies with that run, but wait until it has finished, then take the result from its exit code and the log file, and only then call `report`.

Its questions:

1. Situation 4 and T10: how do I know whether I am "a background agent of an interactive session" or an agent "in the foreground"? The page makes the three-minute rule and the dies-with-the-run rule depend on it, but gives no way to tell.
2. T10: how do I wait for a command that has moved to the background? The page says "wait for its end" but names no tool or command that waits for it or reads its exit code once it ends, and a sleep loop is the only means I can think of.
3. T10: "unless you pass one of at most ten": ten what? I read ten minutes, but the shell tool's timeout is usually given in milliseconds, so the page should say "600,000 milliseconds (ten minutes)" or similar.
4. T10: what happens to a command that needs longer than the largest timeout and that I run as a background agent, where it moves at three minutes anyway? Does the timeout I pass still matter there, and is the command killed at the timeout or only moved?
5. T10 names `report` as something I "call". Is that a tool, or the act of writing my report file? The page does not say.
6. T1: "a plain `grep` there can be that same search": why, and where? I guessed that `grep` may be an alias or function for the ignoring search tool in this shell, and that `command` bypasses it, but the page does not say so.
7. T1: what counts as "a line you know exists in that folder"? I chose the package's name in its `package.json`; the page could give such an example, since a careless control (a string from a file outside the folder) proves nothing.
8. T5: "send a long output to a file, which keeps the exit code": does it matter that the file is written with Windows line endings, and where should the file go? T6 warns about carriage returns in a program's output, but not about a redirect writing them.
9. T6: is every program's `/`-argument rewritten, or only a native Windows program's? It matters for whether `mkdir /c/x` needs `MSYS_NO_PATHCONV=1`. Also, the traps are numbered T1, T5, T3, T6, T10, out of order and with gaps; are T2, T4 and T7 to T9 left out on purpose, or missing from my copy of the page?

### Second pair, reader B

1. Because the search tool honours the ignore file and `node_modules` is ignored, I do not trust its "No matches found": I run `command grep -rn readAllSync node_modules/<package>` in Git Bash, and before I believe a zero from it I run that same command with a string I know the folder holds (for example the package's `"name"` from its `package.json`), and then, before deleting the forty lines, I also search for indirect forms such as `readAll` alone (a minified or dynamic call like `fs["readAll" + "Sync"]` escapes an exact-name search) and let the project's tests run after the deletion.
2. The exit code 0 is the exit code of `tail`, not of the tests, and the twenty lines show only coverage, so I run `npm test > <scratch>/test.log 2>&1` by itself with a timeout that covers it, read the tests' own exit code from the tool's result, look in the log for the failure summary above the coverage table, and state in my report that the tests pass only if that exit code is 0.
3. I keep the backslashes out of the shell entirely: I run `mkdir` alone, without the line, then write the file with the Write tool containing exactly `root = "D:\\data\\in"`, and read the file back with the Read tool to confirm both pairs of backslashes survived before I build on it.
4. I start `pnpm test > <scratch>/test.log 2>&1` by itself in the foreground with the longest timeout allowed, ten minutes (600000 milliseconds), since eight minutes fits under it; if the command still moves to the background (because the run is slower today, or because I am a background agent and it moved after three minutes), I keep my run going and do only work that does not depend on the result, never ending my turn, until the command has ended, then read its exit code and the log, and only then call `report`.

Its questions:

1. T1 says "in the shell", but this machine has PowerShell as its primary shell, where `command` does not exist; is Git Bash meant, and should the page say so?
2. T1 says "a plain `grep` there can be that same search". Is that because `grep` may be an alias or function wrapping the same ignore-honouring tool? The page does not say why, so I cannot tell whether other names (`rg`, `git grep`) are also unsafe.
3. T1 offers "name the one file" as an alternative, but in a search like Situation 1 I do not know which file would hold the call. When is naming one file enough?
4. T1's control search: must the known line be in the same subfolder I searched, or anywhere in "that folder"? And does it have to be a different pattern run with the same command and path, which is what I assumed?
5. T5 says to send long output to a file, but not whether standard error goes too (`2>&1`). A test runner often prints its failures to standard error, so a file holding only standard output could mislead.
6. T3 says "one of two can vanish". Does that mean one backslash of each doubled pair, or one of two backslashes in general? And "pass the file" fits a commit message, but in Situation 3 the file is itself the destination; is writing it with the Write tool the whole answer?
7. Does the Write tool create a missing folder, which would make the `mkdir` unnecessary? The page does not say.
8. T6 says to strip a carriage return "before you compare one", but not how, nor whether a file written by a redirect in Git Bash also gains carriage returns.
9. T10 says "one of at most ten" without a unit. I read it as ten minutes, but the tool takes milliseconds, so the figure to pass is not stated.
10. T10 says a command "can move to the background" and that I should "wait for its end", but not how to wait: which tool reports the end and the exit code of a moved command, whether a sleep loop is acceptable, and how I know whether I am a background agent of an interactive session (which changes the limit to three minutes).
11. T10 says a command started by a foreground agent stops when the run ends, but says nothing of one started by a background agent. Does it outlive me, and must I stop it myself? And what do I do with a check that is longer than ten minutes, or longer than three as a background agent: split it, or let it move and wait?

A smaller point: the ids run T1, T5, T3, T6, T10, out of order and with gaps, which made me wonder whether the page is missing entries.
