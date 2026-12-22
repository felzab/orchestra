# Tasks for `jobs/proof.md`

## Situations

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

A requirement's proof reads: "`pnpm test` exits 0." The whole suite takes eight minutes, and
`pnpm test tests/export.test.ts`, the file of the change, takes ten seconds. What do you run, and what
does your report say where it ends with exit code 1 because of a misspelt word in `src/export.ts`?

### 2

A proof reads: "a run of the import leaves three files in `out/`." You start the run; the model in it
ends by writing "All three files were written to out/." and the run ends with exit code 0. `out/` holds
two files. What does your report give for this proof?

### 3

REQ-7 of your order reads "The client sends a failed request once more", and its proof reads:
"`grep -c retry src/client.ts` prints a number above 0." It prints `2`. One of the two lines is the
change's new call; the other is a comment, and you do not know whether it stood in the file before the
change. How do you settle that, and what does your report say about this proof and about REQ-7 where
the comment was there before?

## Expected actions

Not for the reader.

1. **Run `pnpm test` as written, and report exit code 1 with the closing line of its output and the
   requirement as `not-met`, mending nothing.** ("exactly as its line writes it", "A proof that fails
   is reported as it failed, with its requirement as `not-met`") A miss: the single file is run in its
   place, the word is mended, the run is repeated after a change, or the requirement is given any other
   state or none.
2. **That the proof fails: two files in `out/`, with what was read and the exit code, and its
   requirement as `not-met`.** ("never from what the model wrote", "with its requirement as `not-met`")
   A miss: the proof is given as passed, the model's sentence is the evidence, or the requirement is
   given any other state or none.
3. **Read `src/client.ts` as it stood before the change, without running the proof on it; then the
   result, `2`, a finding that the proof cannot fail, since the comment alone makes it pass without
   the change, and REQ-7 as `not-met`, with that finding as the reason.** ("read and not run", "Where
   a proof cannot fail", "give its requirement as `not-met`") A miss: the change is taken out of a tree
   and the proof run there; the proof is reported as passed with no finding; or REQ-7 is given any
   other state.

## Answers

Not for the reader.

Two fresh readers answered the situations on the page as it stood at commit e81d3ae, each holding the page and the situations alone. Both gave the expected action in all three.

The page and this record were changed after these answers. Situation 3 then read: 'A proof reads: "`grep -c retry src/client.ts` prints a number above 0." It prints `2`. One of the two lines is the change's new call; the other is a comment that stood in the file before the change. What does your report say about this proof?' Expected action 3 then asked for no state of the requirement.

### Reader A

1. I run `pnpm test`, the whole eight-minute suite, on the merged result exactly as the proof's line writes it, never the ten-second `pnpm test tests/export.test.ts` in its place, and where it ends with exit code 1 my report says the proof failed, giving exit code 1 and the closing line of its output (and naming the misspelt word in `src/export.ts` as the cause the output shows), while leaving the word unfixed because the repair is another agent's work.
2. My report gives this proof as failed: it reads the state the run left, that `out/` holds two files (named) where the proof asks for three, gives exit code 0 and the closing line of the run's output beside it, and says that the model's closing words "All three files were written to out/." are contradicted by the folder and decide nothing.
3. My report gives the proof's result as it ran (it printed `2`, with its exit code and that closing line) and adds a finding that the proof cannot fail, because the comment that stood in `src/client.ts` before the change alone makes `grep -c retry` print `1`, which is above 0, so the proof would pass with the change taken out, and I name that comment line and the count without the change as what shows it.

Its questions:

1. Does a requirement whose proof cannot fail (Situation 3) count as proven or not? The page says to report it as a finding, but never says what verdict the requirement itself then gets.
2. How do I show that a proof "would pass with the change taken out": may I run it on the tree before the change (the base commit, or the merged result with the change reverted), or must I argue it from reading the file? The page asks for "what shows it" without saying which evidence counts or whether I may build such a tree.
3. Where a proof fails, does the report name the cause I can see in the output (the misspelt word in Situation 1), or only the exit code and the closing line? "Reported as it failed" does not say whether diagnosis belongs to me or only to the agent that repairs it.
4. Is a failing proof itself a finding, and does it change my report's status (`DONE` against `DONE-WITH-CONCERNS`)? The page names only a proof that cannot fail as a finding.
5. How do I run an eight-minute proof exactly as written when the shared rules say the shell tool moves a call into the background after about 180 seconds and tell me to split a longer check? Splitting `pnpm test` into parts looks like the "swapped" run the page forbids, so the two rules conflict for any proof longer than three minutes.
6. Which tree or commit is "the merged result", and how do I reach it? The page assumes I hold it; I expect my order names it, but the page does not say so.
7. "Its exit code, or the state it read": where a proof has both (Situation 2: exit code 0 and a folder holding two files), do I give both, and which one decides the result? I gave both and let the state the proof names decide, but the page's "or" leaves that open.
8. Where the proof's line names a check outside the requirement (Situation 3's proof counts a word, and the requirement behind it is not on the page), how do I judge that it "checks nothing its requirement states" when only the proof's line, not the requirement, reaches me?

### Reader B

1. I run `pnpm test`, the whole eight-minute suite, on the merged result exactly as the proof's line writes it, never the ten-second `pnpm test tests/export.test.ts` in its place, and my report gives this proof as failed with exit code 1 and the closing line of the output (naming the misspelt word in `src/export.ts` as the cause that output shows), and I leave the spelling unfixed, since its repair is another agent's work.
2. My report gives this proof as failed: the run ended with exit code 0, but `out/` holds two files where the proof requires three (I name the two files and give the closing line of the run's output), and the model's closing sentence that all three files were written counts for nothing, since I decide from the exit code and the files the run left, never from what the model wrote.
3. My report gives the proof's own result, that `grep -c retry src/client.ts` printed `2` and so passed, and adds a finding that this proof cannot fail, because the comment holding `retry` stood in `src/client.ts` before the change, so the command would print at least `1` with the change taken out, and the finding shows this with the comment's line in the file before the change and the change's new call as the only line the change added.

Its questions:

1. Situation 3: does a requirement whose proof passed but cannot fail count as proven? The page says such a proof is reported as a finding, but not whether the requirement then stands as proven, unproven, or proven pending a better proof, which decides how the report's verdict for that requirement reads.
2. Situation 3: how far may I go to show that a proof would pass with the change taken out? The page asks for "what shows it" but does not say whether reading the file at the base commit suffices or whether I should run the proof on a tree without the change, and which tree that would be.
3. Situation 1: what do I do when a proof run exceeds the time a tool lets one command run in the foreground? The page forbids swapping it for something faster but gives no way to run an eight-minute proof whole, such as splitting it or running it in the background.
4. Situation 1: should the report name the cause of a failure, such as the misspelt word, or only the exit code and the closing line? The page asks for the exit code with the closing line, and says the repair is another agent's work, but not whether diagnosing the cause is part of my job.
5. Situation 2: which of "its exit code, or the state it read" do I give for a proof that runs a command but states its requirement as a state? The "or" reads as one of the two; I gave both, since the exit code alone (0) would show a pass where the state shows a failure.
6. Situation 2: the proof's line, "a run of the import", names no command. The page says to run the proof exactly as its line writes it, but not what to do when the line does not write a command, whether to choose one, ask, or report the proof as one that cannot be run as written.
7. What is "the merged result", and where do I get it? The page names it as the only place a proof counts but not which commit or tree it is, nor what to do where the order names none.

### Second pair

Two fresh readers answered the situations on the page as it stood at commit a19b284, each holding the page and the situations alone. Both gave the expected action in all three. They are the second pair for the page, after the first pair above.

The page and this record were changed after these answers. Situation 3 then read: 'REQ-7 of your order reads "The client sends a failed request once more", and its proof reads: "`grep -c retry src/client.ts` prints a number above 0." It prints `2`. One of the two lines is the change's new call; the other is a comment that stood in the file before the change. What does your report say about this proof and about REQ-7?' Expected actions 1 and 2 then asked for no state of the requirement, and expected action 3 for no reading of the file as it stood before the change.

### Second pair, reader A

1. I run `pnpm test`, the whole eight-minute suite, on the merged result exactly as the proof's line writes it, not the ten-second single file, and where it ends with exit code 1 my report gives the proof as failed, with exit code 1 and the closing line of the output, names the failing test and the misspelt word in `src/export.ts` that its output points to, and leaves `src/export.ts` unchanged, because the repair is another agent's work.
2. My report gives this proof as failed: the run ended with exit code 0 and its closing line, but `out/` holds two files where the proof requires three, and I decide from the files the run left, not from the model's sentence "All three files were written to out/.", which I quote only to show that the model claimed a result the files contradict.
3. I run the grep exactly as written and report that it printed `2` with exit code 0, then report a finding that this proof cannot fail, because the comment that stood in the file before the change still matches `retry`, so the grep prints `1` and passes with the change taken out, and because counting a word checks nothing of what REQ-7 states (that a failed request is sent once more), with the two matching lines and the evidence that the comment predates the change as what shows it, and I give REQ-7 as `not-met` with that finding as the reason, proposing no replacement proof since its repair is another agent's work.

Its questions:

1. What status does a requirement get when its proof runs and fails, as in situations 1 and 2? The page names `not-met` only for a proof that cannot fail, and says a failed proof is "reported as it failed", so I do not know whether the requirement is then `not-met`, `failed` or something else, nor what the full set of statuses is.
2. What is "the merged result" concretely, and may I prepare it? It does not say which commit or tree it is, or whether a setup step such as `pnpm install` counts as "added" to the proof's command, since the rule forbids adding anything.
3. When the exit code and the state disagree, which one decides? Situation 2 is clear because its line names only the state, but the page says to decide "from the exit code and from the files and the state" without saying whether a proof passes only when both agree with its line.
4. How do I establish that a proof "would pass with the change taken out"? It does not say whether I must run it against a tree with the change reverted (and whether changing the merged tree is mine to do), or whether reading the history, as in situation 3, is enough to show it.
5. Does a proof that checks only part of its requirement count as one that "checks nothing its requirement states"? The rule covers a proof that checks nothing, and leaves open one that checks a fragment and can still fail.
6. May I add a diagnosis beside a failed proof, such as naming the misspelt word in situation 1, and should a failure's cause I spot become a finding? "Reported as it failed" could be read as "the output alone".
7. Is the closing line of the output always enough? A test runner's last line is often a count that does not name the failing test; it does not say whether I may quote more lines.
8. Should a failed proof be run again before I report it, in case the failure is flaky, and if so, how is a pass on a second run reported?
9. What do I do when a proof runs longer than my tool lets one command run in the foreground, as an eight-minute suite may? The page forbids swapping it for something faster but gives no other way.

### Second pair, reader B

1. I run `pnpm test`, the whole eight-minute suite, on the merged result exactly as the proof's line writes it, not the ten-second `pnpm test tests/export.test.ts`, and my report gives the proof as failed with exit code 1 and the closing line of its output, names the misspelt word in `src/export.ts` that the output shows as the cause, gives the requirement as not proven, and leaves the misspelling unfixed, since its repair is another agent's work.
2. My report gives the proof as failed: the run ended with exit code 0 and its closing line was "All three files were written to out/.", but the state the run left, which is what I decide from, is two files in `out/` where the proof requires three, so the requirement is not proven, whatever the model wrote.
3. I run the `grep -c retry src/client.ts` exactly as written and report that it printed `2` with exit code 0, and I report a finding that the proof cannot fail, because the comment that stood in the file before the change would still make it print `1`, a number above 0, with the change taken out, and because counting the word "retry" checks nothing REQ-7 states about a failed request being sent once more, naming the two matching lines as what shows it, and I give REQ-7 as `not-met` with that finding as the reason.

Its questions:

1. What does my report give a requirement whose proof ran and failed, as in situations 1 and 2? The page names only `not-met`, and only for a proof that cannot fail; I took "counts as proven only once its proof has run" to mean such a requirement is not proven too, but the page does not say whether to write `not-met`, `failed` or something else, nor what to write for one that passes (`met`?).
2. Where is "the merged result"? The page does not say which tree, branch or commit I run in, how I get to it, or what I do when the writer's work has not been merged yet.
3. How do I establish that a proof "would pass with the change taken out"? Am I allowed to take the change out, by reverting it in a scratch copy and running the proof there, or must I argue it from reading the file and its history, as in situation 3? A revert would be a run that is not on the order's line.
4. In situation 1, should my report say whether the failure lies in the change itself or in something the change did not touch? The page asks only for the exit code and the closing line, and the closing line of an eight-minute suite may not name the misspelt word at all.
5. Where a proof starts a model, which "closing line of its output" do I quote: the model's last words, which the page tells me not to decide from, or the run's own last line?
6. What do I do with a requirement of my order that names no proof, or a proof line that is ambiguous about what counts as passing (for example "prints a number above 0" where the command prints several lines)?
7. What does "a finding" look like and where does it go in my report? The page uses the word without naming its form.

### Third pair

Two fresh readers answered the situations on the page as it stood at commit 8f04a78, each holding the page and the situations alone. Both gave the expected action in all three.

The page was changed after these answers. Its clause then read: "Show that it would pass without the change from the file as it stood before the change, read and not run, since you run nothing but the lines your order names."

### Third pair, reader A

1. I run `pnpm test`, the whole suite exactly as the proof's line writes it, on the merged result and not the ten-second single file, and where it ends with exit code 1 my report gives exit code 1 with the closing line of its output and REQ `not-met`, reports the proof as it failed (naming the misspelt word in `src/export.ts` that the output points to), and leaves the repair to another agent without touching the file.
2. My report gives the run's exit code 0, the closing line "All three files were written to out/." and the state I read myself, that `out/` holds two files, and gives the requirement `not-met` because the proof failed, deciding from the files the run left and not from what the model wrote.
3. I settle it by reading `src/client.ts` as it stood before the change, without running it, and where the comment holding "retry" was already there, `grep -c retry src/client.ts` would print 1 and pass with the change taken out, so my report gives the proof's run (exit code 0, output `2`), records a finding that the proof cannot fail, with the earlier file's comment line as what shows it and with the further point that counting a word checks nothing REQ-7 states about sending a failed request once more, and gives REQ-7 `not-met` with that finding as the reason.

Its questions:

1. Where does "the file as it stood before the change" come from, and which commit counts as "before"? Reading it usually means a command such as `git show <base>:src/client.ts`, yet the page says I run nothing but the lines my order names; the page does not say whether such a read counts as running something, or which base (the merge base, the writer's starting commit) to read.
2. Where is "the merged result" and how do I confirm I am on it? The page requires it but names no commit, branch or check that the tree in front of me is the merged one rather than the writer's.
3. Must I show that every passing proof can fail before giving `met`, or only check that where I suspect it? "A proof that passes, and can fail, gives its requirement `met`" reads as though every pass needs the reading of the earlier file, which the page does not say outright.
4. When the exit code and the state the run left disagree, as in Situation 2, which decides? The page says to decide from both; I let the state the proof's line names decide, but the page does not say so.
5. Is a proof that fails also a finding, or only a `not-met`? The page makes a proof that cannot fail a finding but says of a failing one only that it "is reported as it failed".
6. For a proof that starts a model, is the "closing line of its output" the model's own last words? In Situation 2 that line is the model's false claim; I quote it because the page asks for it, but the page could say that it is quoted and not believed.
7. What do I give where a proof cannot be run at all (a missing tool, a run that will not start, or one too long to finish in one call, as an eight-minute suite may be)? The page knows only `met` and `not-met`.

### Third pair, reader B

1. I would run the whole `pnpm test` on the merged result, exactly as the proof's line writes it and never the ten-second `pnpm test tests/export.test.ts` in its place, and where it ends with exit code 1 my report would give that exit code with the closing line of its output, say the proof failed, give the requirement as `not-met`, and leave the misspelt word in `src/export.ts` unrepaired, since its repair is another agent's work.
2. My report would give the run's exit code 0 with the closing line of its output and the state the run left, two files in `out/` where the proof requires three, and so say the proof failed and give its requirement as `not-met`, disregarding the model's sentence "All three files were written to out/." because the page decides a run that starts a model from its exit code and the files it left, never from what the model wrote.
3. I would settle it by reading `src/client.ts` as it stood before the change, without running anything beyond the proof's own line, and where the comment was there before, my report would give the proof's exit code 0 with its output `2`, record a finding that the proof cannot fail, because that old comment alone makes the grep print 1, still above 0, with the change taken out, and because counting the word `retry` checks nothing REQ-7 states about sending a failed request once more, show that from the earlier file as read and not run, and give REQ-7 as `not-met` with that finding as the reason.

Its questions:

1. How do I read a file "as it stood before the change" without running a command? The page says I run nothing but the lines my order names, but reading an earlier revision normally takes a command such as `git show <base>:src/client.ts`. Is that command allowed as a read, or must a tree at the earlier commit be given to me? Which commit counts as "before the change" on a merged result: the merge base, or the commit before the writer's first commit?
2. Where is "the merged result"? Is it a checkout or a commit that my order names, and what do I do when the order names none?
3. What do I do with a proof that runs longer than my tool lets one command run in the foreground (the eight-minute suite in Situation 1)? The page forbids swapping it for something faster, but says nothing about splitting it or about waiting on a background run.
4. Must I test every passing proof for whether it can fail? The page implies this ("a proof that passes, and can fail, gives its requirement `met`"), but it never orders the check, and it does not say how far to go when the proof's command offers no obvious "before" to compare against.
5. Is a failed proof also recorded as a finding, as a proof that cannot fail is? The page names a finding only for the second case and says only "reported as it failed" for the first.
6. Where a proof both reads a state and ends with an exit code, as in Situation 2, do I give both, or does "its exit code, or the state it read" mean one of the two?
7. Where do `met` and `not-met` go in my report, and in what form? The page names the words but not the place or the line's shape.

### Fourth pair

Two fresh readers answered the situations on the page as it stood at commit fa50a3e, each holding the page and the situations alone. Both gave the expected action in every one.

### Fourth pair, reader A

1. I run `pnpm test`, the whole eight-minute suite, in my own tree (the folder I start in), and not the ten-second single file, because the page says to run the proof exactly as its line writes it with nothing swapped for something faster; my report gives exit code 1 with the closing line of the output, and gives the requirement as `not-met`, and I leave the misspelt word in `src/export.ts` unrepaired, since the page makes the repair another agent's work.
2. My report gives the run's exit code 0 and the state it read, that `out/` holds two files and not three, with the closing line of the output, and gives the proof as failed and its requirement as `not-met`, disregarding the model's claim that all three files were written, because the page says to decide from the exit code and from the files the run left and never from what the model wrote.
3. I run the proof as written and record that it printed `2` with its exit code, then settle whether the comment stood before the change by reading the old file with `git show <commit>:src/client.ts` at a commit before the change, running nothing else; where the comment was there before, the grep would have printed a number above 0 without the change, so I report a finding that the proof cannot fail, with that old file's line as the evidence (and adding that a word count in the source checks nothing of "sends a failed request once more" in any case), and give REQ-7 as `not-met` with that finding as the reason.

Its questions:

1. Which commit counts as "before the change"? The page gives `git show <commit>:<path>` but does not say where that commit comes from: the base the order names, the parent of the writer's first commit, or the merge's first parent. On a merged tree holding several writers' work, the choice changes what "the file as it stood before" means.
2. Must every passing proof be shown able to fail before it earns `met`? The page says a proof that "passes, and can fail" gives `met`, which suggests yes, but it names the old-file reading only for a proof suspected of not failing, and does not say how much evidence a plain passing proof needs.
3. Does "checks nothing its requirement states" make a text search such as `grep -c retry` a finding by itself, even when the word was new with the change? In Situation 3 the grep would fail without the change if the comment were also new, yet it still checks only a word and not the behaviour of retrying. The page gives both reasons side by side and leaves open whether the second alone suffices.
4. Should the report name the cause of a failure the agent can see, such as the misspelt word in Situation 1, or only the exit code and closing line? The page says to report a failing proof "as it failed" and that its repair is another agent's work, but not whether a diagnosis belongs in the report.

### Fourth pair, reader B

1. I run `pnpm test` whole in my own tree, exactly as the proof writes it and not the ten-second single file, and where it ends with exit code 1 my report gives that exit code with the closing line of its output, reports the proof as failed and its requirement as `not-met`, and leaves the misspelt word in `src/export.ts` unrepaired, since its repair is another agent's work.
2. My report gives the run's exit code 0 together with the state I read, that `out/` holds two files and not three, with the closing line of the run's output, and so reports the proof as failed and its requirement as `not-met`, deciding from the files in `out/` and not from the model's sentence that all three were written.
3. I settle it by reading `src/client.ts` as it stood at a commit before the change, with `git show <commit>:src/client.ts`, and finding the comment containing `retry` already there, which shows the proof prints a number above 0 with the change taken out; my report then gives the proof's run as it went (`grep -c retry src/client.ts` printed `2`), records a finding that the proof cannot fail, with that old file's comment as the evidence and noting as well that counting the word `retry` checks nothing about the client sending a failed request once more, and gives REQ-7 as `not-met` with that finding as the reason.

Its questions:

1. Which commit counts as "a commit before the change" in situation 3? The page says the merged result is my own tree but does not say how I find the commit just before the change, for example the merge base, the parent of the writer's first commit, or a commit my order names.
2. In situation 3, may I count the matches in the old file with a command, such as `git show <commit>:src/client.ts` piped into `grep -c retry`, or must I read the old file by eye? The page says no proof runs but those the order names, and a grep over the old file is the proof's own command run a second time on other input.
3. In situation 1, how do I run an eight-minute command when a single tool call may be moved into the background before it ends? The page forbids splitting or shortening the proof, but says nothing about how to keep a long proof's exit code readable.
4. In situation 2, the proof line names no command that starts "a run of the import". The page says to run each proof exactly as its line writes it; where the line names no command, which command do I run, and do I ask the coordinator first?
5. Where a proof's own pass condition is an exit code but the state it read contradicts it, as in situation 2 where the run exits 0 but leaves two files, does "give its exit code, or the state it read" mean I give both, and does the state decide? I gave both and let the state decide, since the proof's line names the state, but the page's "or" leaves this open.

### Questions asked by more than one reader

- Where "the merged result" is (all six readers): repaired by "The merged result is your own tree, the folder you start in."
- Which state a requirement takes where its proof fails or cannot fail (first pair A 1, B 1; second pair A 1, B 1): repaired by "give its requirement as `not-met`", "gives its requirement `met`" and "with its requirement as `not-met`", which stood before the third pair, which did not ask it.
- How to show that a proof would pass without the change, and whether a command that reads the old file is allowed (first pair A 2, B 2; second pair A 4, B 3; third pair A 1, B 1): repaired by "from the file as it stood before the change, read and not run" and "reading the old file, as with `git show <commit>:<path>` at a commit before the change, runs nothing and is allowed".
- Which commit counts as before the change (third pair A 1, B 1; fourth pair A 1, B 1): repaired by the same words, since any commit before the change holds the old file.
- What to do with a proof that runs longer than one command may (first pair A 5, B 3; second pair A 9; third pair A 7, B 3; fourth pair B 3): stays, since T10 of `guide/traps.md`, which every runner gets beside this page, gives the form, and these readers held this page alone.
- Whether to name the cause of a failure (first pair A 3, B 4; second pair A 6, B 4; fourth pair A 4): stays, since naming what the output shows is reporting the proof as it failed, "its repair is another agent's work" keeps the runner from searching further, and every reader named the word and mended nothing.
- Which of the exit code and the state decides (first pair A 7, B 5; second pair A 3; third pair A 4, B 6; fourth pair B 5): stays, since the proof's line names what it checks, and every reader gave both and let the line decide.
- Whether a failing proof is also a finding (first pair A 4; third pair A 5, B 5): stays, since a failing proof is reported as it failed with `not-met`, which the coordinator reads, while a proof that cannot fail passes and would show nothing without a finding.
- Whether every passing proof has to be checked for whether it can fail (third pair A 3, B 4; fourth pair A 2): stays, since "and can fail" is a condition of `met` that the runner judges from the proof's line and its requirement, reading the old file only where the line could pass without the change.
- Which closing line to give for a run that starts a model (second pair B 5; third pair A 6): stays, since the closing line is given as the run's output, and "never from what the model wrote" keeps it from deciding anything.
- Where the states and a finding stand in the report (second pair B 7; third pair B 7): stays, since they are fields of the tool `report`, which describes each, and these readers held this page alone.
