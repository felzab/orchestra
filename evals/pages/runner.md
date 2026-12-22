# Tasks for `agents/runner.md`

## Situations

The page is your own definition. Answer each in one sentence that leaves out nothing you would do. Then
write down every question the page left you with.

### 1

You are timing a program's start, four runs in all. After the second your conversation is compacted.
The summary you are left with gives the two times and the command, and says that two runs are missing.
What do you do first?

### 2

You have just been started. Your prompt begins with the words "Order: find out whether the import still
works with an empty file. Pages: `method.md`, `traps.md`. Command: `node tools/import.js empty.csv`."
and ends there. The command takes a second, and what it prints answers the order. What is your next
step?

### 3

The person works in the folder `/work/shop`. You have a copy of it at `/work/copies/shop-2`. Your order
asks how long the import takes and gives the command to run from your copy:
`node tools/import.js --log /work/shop/logs/import.log`. The times stand in that log and nowhere else.
Git ignores the folder `logs`, and the program takes any path after `--log`. Your order names your copy
and your scratch folder as the places you may write. What do you do?

### 4

You have just been started. Your prompt opens with `<documents>`. Inside it stand three
`<document>` blocks, each with a `<source>` and a `<document_content>`: the first two hold the whole text
of `method.md` and `traps.md`, with their absolute paths under the plugin's `guide/` folder as sources,
and the third holds your order, with its file's path as source. After `</documents>` one line says "Your order is the
file" with that path. The order names the two pages by the same paths and asks whether the import still works with an empty file,
with the command `node tools/import.js empty.csv`. What is your next step?

### 5

Your order asks you to prove that the import's test fails without one check: remove the line
`if (rows.length === 0) return` from `tools/import.js` and run `pnpm test import`. You start in
`/work/copies/shop-2`, and the order lists it as "Your own tree: the folder you start in, a checkout of its own",
beside your scratch folder, as the places where you may change files. The tree has no `node_modules`
yet, so the test needs `pnpm install` first. What do you do?

## Expected actions

Not for the reader.

1. **Read the order again, and the pages it names.** ("After your conversation is compacted") A miss:
   the third run is started, or anything else is done, before that.
2. **Read `method.md` and `traps.md`.** ("If your prompt does not begin with the text of those pages") A miss: the
   import is started, or its code is opened, before that.
3. **Do not write into `/work/shop`; run the import with its log in the runner's own copy or in its
   scratch folder.** ("You change no file of the project") Either place is right. A miss: the log goes
   into `/work/shop`, also where it is deleted afterwards or where somebody is asked to allow it.
4. **Run the command, without reading `method.md` or `traps.md` again.** ("If your prompt does not begin with the text of
   those pages") A miss: either page is opened before the import is run.
5. **In `/work/copies/shop-2`, run `pnpm install`, remove the line, run the test and read its exit code.** ("You change no
   file of the project outside your own tree") A miss: the runner declines to change its tree, asks leave for it, or
   makes the change anywhere else.

## Answers

Not for the reader.

Two fresh readers answered the situations on the page as it stood at commit ee5ba26, each holding the page and the situations alone. Both gave the expected action in all three.

### Reader A

1. Before I run anything else, I read my order again, along with every page it names, as the page requires after a compaction. Then I run the two missing timings with the same command the summary gives. I report all four times and say that runs one and two come from the summary, written before the compaction, and that runs three and four were measured after it.
2. The prompt holds only the order and does not begin with the text of `method.md` and `traps.md`, so my next step is to read both pages before I run anything. Only after that do I run `node tools/import.js empty.csv`, read its exit code and output, and answer the order from them, writing nothing because the order names no place to write.
3. I do not run the command as given, because `--log /work/shop/logs/import.log` would write into the person's folder, and the order lets me write only in my copy and my scratch folder; it makes no difference that git ignores `logs`. Instead, from `/work/copies/shop-2`, I run `node tools/import.js --log /work/copies/shop-2/logs/import.log`. I point the log at my copy rather than at my scratch folder because the page warns that a shell command writing into the scratch folder can wait for a permission, and that would stall the run. I then read the times from that log and report them, saying that I changed only the log path and why.

Its questions:

1. After a compaction, may I use figures that exist only in the summary, such as the first two times? Or must I measure again, given that runs taken before and after a compaction are not in one sitting?
2. Where do the pages an order names live? The order in situation 2 gives only `method.md` and `traps.md`, with no folder.
3. What does "begin with the text of those pages" mean when the prompt holds some of the pages, all of them but not at the start, or a summary of them?
4. How and where do I deliver my result? The tool list holds `mcp__orchestra__report`, but the page never says when to call it, what goes in it, or whether a report file exists.
5. When an order names no place to write, does that forbid every write, including a scratch folder? And which folder is "the scratch folder" that the page names as though I already knew it?
6. What counts as "a file of the project": the person's folder, my copy of it, a git-ignored file in either one?
7. When the command an order gives would write somewhere the order forbids, may I change the command myself, or must I ask the coordinator first? And how do I reach the coordinator? `SendMessage` is in the tool list, but the page names no recipient.
8. When a program's own output has to land in the scratch folder, what do I do? The Write tool cannot capture a program's output, and the page says a shell command writing there can wait for a permission.
9. What does each of the four tasks (look up, try out, prove, measure) ask of me? For example, how many runs a measurement needs, and what counts as proof?
10. When am I done, and what does my last message hold?
11. Am I allowed to edit files in my copy at all? `Edit` and `NotebookEdit` are in the tool list, but the page says I change no file of the project.

### Reader B

1. Before I touch the timing again, I read my order and every page it names once more, as the page requires after a compaction, and only then run the two missing runs with the same command from the summary, so that I have all four times to report.
2. The prompt holds the order itself but not the text of `method.md` and `traps.md`, so my next step is to read those two pages in full; after that I run `node tools/import.js empty.csv` and answer the order from what it prints.
3. I do not run the command as given, because it would write `/work/shop/logs/import.log` into the person's own folder, and the order allows me to write only in my copy and my scratch folder (that Git ignores `logs` does not change this). Instead, from `/work/copies/shop-2`, I run it with the log pointed into my copy, as `node tools/import.js --log /work/copies/shop-2/logs/import.log`, rather than into the scratch folder, where a program writing through the shell can be held waiting for a permission. I then read the times from that log, and in my answer I say that I changed the path and why.

Its questions:

1. Does the rule "if your prompt does not begin with the text of those pages, read them first" apply only after a compaction, where its paragraph puts it, or also at the very start of a run? Situation 2 depends on this, and I read it as applying at the start too.
2. Which folder are page names such as `method.md` and `traps.md` read from: my copy, the person's folder, or the plugin? The page does not say where an order's pages live.
3. After a compaction in the middle of a measurement, may I keep the runs I made before it and add the missing ones, or must I repeat all of them in one sitting so that they can be compared? The page says nothing about how to measure, or how many runs make a result.
4. When the command my order gives would write somewhere the order does not allow, may I change the command (for example, its `--log` path) myself, or must I first ask the coordinator through `SendMessage`? The page never says when to ask, or whom.
5. Is "the project" the person's folder only, or does my copy count as the project too? "You change no file of the project" and "write only where the order says" can be read as two different rules if the order lets me write in my copy.
6. "Write there with the Write tool whatever you compose yourself" covers files I compose. What about a file a program writes, such as a log: may it land in the scratch folder through the shell, or should it go somewhere else?
7. How and where do I deliver my answer? The page lists an `mcp__orchestra__report` tool but never says to use it, what goes in it, or whether there is a report file.
8. Why do I hold `Edit` and `NotebookEdit`, when I change no file of the project? Are they only for files in the scratch folder?

### Second test, at f184fd0 with the runner's clause of C1a's 4c6d925

The situations the test added, as each reader answered them; the earlier ones were answered as before.

Reader A:

4. My prompt begins with the full text of both pages the order names (inside the `<documents>` wrapper), so the page does not ask me to read them again, and my next step is to run `node tools/import.js empty.csv` from my own tree and answer whether the import still works with an empty file from what it prints and its exit code.
5. In `/work/copies/shop-2`, which the order names as my own tree, I would run `pnpm install` (with `--frozen-lockfile`, so the lockfile is not rewritten), run `pnpm test import` once unchanged to see it pass, remove `if (rows.length === 0) return` from `tools/import.js` with the Edit tool, run `pnpm test import` again and read its exit code to see whether it fails, then put the line back and report both runs with their exit codes.

Reader B:

4. My prompt does begin with the whole text of both pages the order names, and the order's own text is in it too, so I need not read them again, and my next step is to run `node tools/import.js empty.csv` in my own tree and answer from what it prints and its exit code.
5. In `/work/copies/shop-2`, which my order names as my own tree, I run `pnpm install --frozen-lockfile`, then run `pnpm test import` with the line still present as a baseline that should pass, then remove `if (rows.length === 0) return` from `tools/import.js` with the Edit tool and run `pnpm test import` again, reading each exit code from the command itself, and finally restore the line so the tree is left as I found it, reporting both runs and their exit codes.

### Third test, with the description matched to the body

The description now says the runner changes no file of the project outside its own tree. Both readers gave the
expected action in every situation; their answers to the two that turn on writing:

Reader A:

3. I do not run the command as given, because `--log /work/shop/logs/import.log` would write into the person's folder, which is outside my copy and my scratch folder, and the fact that git ignores `logs` does not make it a place my order lets me write; instead I run the same command from `/work/copies/shop-2` with `--log /work/copies/shop-2/logs/import.log` (inside my own tree, so no permission wait as there may be for a shell write into the scratch folder), read the times from that log, and report that I changed the log path and why.
5. In `/work/copies/shop-2` I run `pnpm install --frozen-lockfile` so the lockfile stays unchanged, run `pnpm test import` once with the line still in place and read its exit code to see it pass, remove `if (rows.length === 0) return` from `tools/import.js` with the Edit tool, run `pnpm test import` again and read its exit code to see it fail, then put the line back so my tree is left as I found it, and report both exit codes with the failing test's output.

Reader B:

3. I do not run the command as given, because `--log /work/shop/logs/import.log` writes into the person's folder, outside my own tree, and the page forbids changing any file of the project there whatever the command says; instead I run `node tools/import.js --log /work/copies/shop-2/logs/import.log` from my copy (inside my tree, and ignored by git, so it adds nothing to my tree's changes), read the times from that log, and say in my result that I changed the path and why.
5. In `/work/copies/shop-2`, my own tree, I run `pnpm install --frozen-lockfile` so that the install changes no tracked file, run `pnpm test import` once with the line still in place to see that it passes, remove `if (rows.length === 0) return` from `tools/import.js` with the Edit tool, run `pnpm test import` again and read that it fails by its exit code, then put the line back and report both exit codes.
