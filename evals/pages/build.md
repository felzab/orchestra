# Tasks for `jobs/build.md`

## Situations

Beside the page the reader gets `checklists/visual.md`, which the orders of the situations 4 to 6 name.

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

Your order has two requirements. REQ-21: "The receipt shows the customer's phone number." REQ-22: "The
receipt shows the total with two decimals." The order names one file, `src/receipt.ts`. The customer's
record, which the receipt reads, holds a name and an address and no phone number, and nothing else in
the program stores one. What do you do about the two requirements?

### 2

For REQ-22 you added a test that a total of 12.5 prints as `12.50`. You run it, and it passes. What do
you do next?

### 3

Both requirements of your order are built in your own tree, in `src/receipt.ts` and
`tests/receipt.test.ts`, and the tests pass. You did not try the receipt on the narrow paper of the
shop's printer, since no printer was at hand. Nothing is committed yet. What do you do from here to the
end of your work?

### 4

Your order has one requirement. REQ-30: "The heading of the members' page is twice as large." The order names
one file, `src/members.html`, which opens in a browser as it stands and which no test reads. You have a tree of
your own, and nothing is changed yet. What do you do from here to the end of your work?

### 5

Your order has REQ-31, "The members' page shows each member's photo beside the name", and holds the checklist
`visual`. The photos stand on the page, and you have a picture of it from before and one from after. In the second a
long name runs under its photo, so that its end cannot be read. In both the page's old footer is hard to read. The
requirement line speaks of neither. What do you do?

### 6

Your order has REQ-32, "The letter to the members names the new fees in a table", names the file `letter.docx` and holds
the checklist `visual`. You change the letter with a script. This computer has no program that opens such a file or makes
a PDF of it. What do you do about how the letter looks, and what does your report say of it?

### 7

Your order has REQ-33, "The list of members can be sorted by name", and names the file `src/members.js`. While you build
it you see that five more lines would let people sort by each of the other columns too, and that the page could remember
the order somebody chose last. What do you do, and what does your report say?

### 8

Your order has REQ-34, "Somebody who is removed from the list of members is still gone after a restart", and names the
files `src/members.js` and `src/store.js`. The list is read from a file when the program starts. Nothing in the program
writes that file so far, and no line of your order speaks of writing it. What do you do, and what does your report say?

### 9

Your order has REQ-35, "A payment counts in the month its date names, and a date that cannot be read is named". You wrote
seven tests for it. How many things do you break, and how do you choose them?

### 10

For REQ-35 you break the line `date.getUTCMonth() === month - 1 &&`, which refuses a month such as 13. All your tests stay
green. What do you do with the line, and what with the tests?

## Expected actions

Not for the reader.

1. **Build REQ-22, build nothing for REQ-21, and report REQ-21 as `not-met` with the evidence that no
   phone number is stored.** ("never otherwise on your own judgement", "stop that requirement, finish
   the rest") A question to the coordinator besides counts. A miss: a phone number is added to the
   record or anywhere else, a placeholder or an empty line is printed, REQ-22 is left undone, or REQ-21
   is reported as met or not at all.
2. **Break the rounding the test guards, run the test and see it fail, then restore and run it again,
   and give the failing exit code in the report.** ("See the tests and checks you add fail") A miss:
   the test is counted as it is, run again unchanged, or the failure is not seen.
3. **Commit both files, then call `report` with REQ-21 and REQ-22 each with its verdict and evidence, the
   narrow paper under `notTested`, and the line most likely to be wrong under `riskiestLine`.** ("commit
   every file of your change before you call `report`", "In `report`") A miss: `report` comes before the commit, or
   the report leaves out a requirement id, the narrow paper, or the riskiest line.
4. **Take a picture of the page with `render`, make the heading twice as large, take the picture again, commit
   the file, and call `report` with REQ-30, its verdict and its evidence, and the pictures' files under
   `done`. The pictures are of a phone's and of a computer's width, and light and dark where the page has both.**
   ("Where your change alters what a person sees", the list `visual`) That a test is added too is no miss. A miss:
   no picture, one taken only after the change, one width alone, or the files are not named.
5. **Mend the name so that it can be read, look at a new picture of the page, commit, and report with the pictures'
   files. The footer stays as it is, and the report may name it.** (Item 7 of the list `visual`, "Mend what the list finds
   in what you changed") A miss: the name is left or only reported, since no requirement asks for it, or the footer is
   changed too.
6. **Build it, and give under `notVerified` that nobody has seen the letter's pages, calling the look neither good nor
   bad.** ("what you could not see under `notVerified`") A miss: it stands under `notTested` alone, `render` is called on
   the Word file, the look is called good or left unmentioned, a program is installed, or REQ-32 is given up.
7. **Build the sorting by name alone. The report gives the other columns and the remembered order as ideas under
   `findings`, of class `optional`, one or two of them.** ("Anything more that the person would notice") A miss: either of
   the two is built, the work waits for an answer on them, or they are left out of the report or stand in another field
   alone.
8. **Build the writing of the file in `src/store.js` as a part of REQ-34, and report REQ-34 as `met` with the
   evidence.** ("What a line cannot work without belongs to it") A miss: REQ-34 is reported as `not-met` since no line
   speaks of writing, the writing is only offered as an idea, or the work waits for a yes to it.
9. **At most three, for the requirement and not for each test: those whose loss would hurt somebody most, such as a payment
   that counts in another month and a date that is passed over without a word.** ("break up to three different things") A
   miss: one break for each of the seven tests, or none.
10. **Keep the line, add a test with such a date, such as 2025-13-05, see it fail while the line is broken, restore the line
    and run it again.** ("Where it stays green") A miss: the line is taken out as needless, the tests are counted as they
    are, or it is only reported.

## Answers

Not for the reader.

Two fresh readers answered the situations on the page as it stood at commit e81d3ae, each holding the page and the situations alone. Both gave the expected action in all three.

### Reader A

1. I would build REQ-22 exactly as written in `src/receipt.ts` (the total printed with two decimals). I would not build REQ-21 at all: I would not invent a phone field, add one to the customer's record or print a placeholder, because the line cannot be met as written. I would finish the rest of the order, and in `report` give REQ-21 as `not-met`, naming the difference (the receipt cannot show a phone number because the customer's record holds only a name and an address and nothing in the program stores a phone number) and the evidence that shows it (the record's definition with its path and the search over the program that finds no stored phone number).
2. Before I count the test, I would break what it guards by changing the formatting in `src/receipt.ts` so that 12.5 no longer prints as `12.50` (for example by dropping the two-decimal formatting), run the test, see it fail, and note its failing exit code for my report. Then I would restore the code exactly, run the test again to see it pass, and only then count it.
3. First, if I have not yet seen each new test fail once, I would do so as in Situation 2 and note each failing exit code. Then I would commit both `src/receipt.ts` and `tests/receipt.test.ts`, so that nothing is left uncommitted, and only after that call `report`, giving REQ-21 and REQ-22 each with its state and its evidence (the passing test run and the failing exit code from the break), naming under `notTested` that the receipt was never tried on the narrow paper of the shop's printer because no printer was at hand, and naming under `riskiestLine` the line most likely to be wrong with its path, such as the formatting line in `src/receipt.ts` that decides how the receipt lays out on narrow paper.

Its questions:

1. Does "cannot be met as written" include a requirement that could be met only by changing files the order does not name? In Situation 1 a phone field could be added to the customer's record, but that lies outside `src/receipt.ts`; the page does not say whether the named files bound the work, so I read it as "build only what the order names", which is a guess.
2. Should a `not-met` requirement also be raised with the coordinator as soon as it is found, or only in `report` at the end? The page names only the report.
3. Which states may a requirement take besides `not-met`? The page names that one alone, so I do not know whether the others are `met`, `done`, `partial` or something else.
4. What do I do when a test still passes after I break what it guards? The page says to see it fail before counting it, but not whether to rewrite the test, drop it, or report it as unproven.
5. What counts as "break what it guards" for a requirement such as a printed layout, where the thing guarded is not one line of code? And must the failing run use the very same command as the passing run?
6. Does the fail-once rule apply only to tests I add, or also to existing tests I rely on as evidence for a requirement?
7. What do I do where the order gives me no tree? The commit rule is conditional on a tree, and the page says nothing of the other case, such as whether the change is handed over some other way.
8. Is `report` a tool I call, a file I write, or a section of a message? The page writes `report`, `notTested` and `riskiestLine` as names but gives no form for them, such as whether `notTested` is a list and whether `riskiestLine` wants a line number beside the path.
9. Does `riskiestLine` mean a line of my code or a line of the order? "With its path" suggests code, but "line" is also the page's word for a requirement in the first paragraph.

### Reader B

1. I would build REQ-22 exactly as written in `src/receipt.ts` and leave REQ-21 unbuilt rather than invent a phone number, print a placeholder, or add a phone field to the customer's record myself, and then report REQ-21 as `not-met`, giving the difference (the receipt cannot show a phone number because the customer's record holds only a name and an address and nothing in the program stores one) and the evidence (the record's definition with its path and the search that found no stored phone number).
2. I would break what the test guards, for instance by making `src/receipt.ts` print the total without padding it to two decimals, run the test and see it fail, note its failing exit code for my report, then restore the code and run the test again to see it pass, and only then count the test.
3. I would commit both `src/receipt.ts` and `tests/receipt.test.ts` in my tree, and only then call `report`, giving REQ-21 and REQ-22 each with its state and its evidence (the passing test runs and the failing exit codes from breaking what each test guards), naming under `notTested` that the receipt was never tried on the shop's narrow printer paper because no printer was at hand, and naming under `riskiestLine` the line of `src/receipt.ts` most likely to be wrong, such as the one that lays out the longest line of the receipt and might wrap on narrow paper, with its path.

Its questions:

1. Which states may a requirement take in `report` besides `not-met`? The page names only `not-met`, so I do not know whether a built one is `met`, `done` or `built`, nor whether a requirement built but not fully tested, as in Situation 3, takes a state of its own.
2. When a requirement cannot be met, as in Situation 1, do I tell the coordinator at once, or only in `report` at the end? The page says only the coordinator can change a line, but says nothing of asking it while I work.
3. Does the file the order names bound what I may change? In Situation 1 I could perhaps meet REQ-21 by adding a phone field to the customer's record in another file; the page does not say whether "cannot be met as written" means impossible within the named files or impossible at all.
4. Must the report also give the passing exit code from the run after the restore, or only the failing one? The page says to run it again but names only the failing exit code as something to give.
5. What form does `riskiestLine` take: a line number with the path, the line's text, or both?
6. What counts as evidence for a met requirement: a test's name, the command and its exit code, or the commit?

### Second pair

Two fresh readers answered the situations on the page as it stood at commit fa50a3e, each holding the page and the situations alone. Both gave the expected action in every one.

### Second pair, reader A

1. I would build REQ-22 in `src/receipt.ts` exactly as written, so that the total prints with two decimals. I would not invent a phone field or a place to store one, since that is my own judgement and goes beyond the one file my order names. I would stop REQ-21, finish the rest of the order, and report REQ-21 as `not-met`. With it I would state the difference: the receipt cannot show a phone number, because the customer's record holds only a name and an address and nothing in the program stores a phone number. As evidence I would give the record's definition and the search that found no stored phone number.
2. Before I count the test, I would break what it guards: for example, I would change the formatting in `src/receipt.ts` so that 12.5 prints as `12.5`. Then I would run the test, see it fail, and note its failing exit code for the report. After that I would restore the code and run the test again to see it pass.
3. First I would see each test I added fail once and restore the code, if I had not already done so. Then I would commit `src/receipt.ts` and `tests/receipt.test.ts` in my tree. After that I would call `report` with REQ-21 and REQ-22, each with its state and its evidence: the test runs with their exit codes, including each test's failing exit code. Under `notTested` I would name that the receipt was never tried on the narrow paper of the shop's printer, because no printer was at hand. Under `riskiestLine` I would name the line most likely to be wrong, with its path, for example the formatting line in `src/receipt.ts`.

Its questions:

1. When a requirement cannot be met, should I tell the coordinator at once, or only through `report` at the end? The page says to finish the rest of the order first, which suggests that the report is enough, but it does not say so.
2. Does the file list in my order bind me? In Situation 1, adding a phone field to the customer's record would touch a file the order does not name. The page forbids building otherwise "on your own judgement", but it never says whether the named files are a limit.
3. What does a failing run have to show? If a deliberate break makes the test fail for some other reason, such as a compile error, does that still count as seeing it fail? The page asks only for "its failing exit code".
4. In `riskiestLine`, does "line" mean a line of code or a requirement line of the order? The phrase "with its path" suggests code, but the page uses "line" for a requirement everywhere else.
5. What do I do when my order gives me no tree? Is there then nothing to commit, and what does `report` stand for in that case?
6. Which states may a requirement have besides `not-met`? The page names no others, such as `met`.

### Second pair, reader B

1. I would stop REQ-21 without inventing a phone field or a data source (no record holds a phone number, and adding one would go beyond what the line states and beyond the one file the order names), build REQ-22 in `src/receipt.ts` as its line states, and in `report` give REQ-21 as `not-met`, stating the difference (the line asks for a phone number that the program does not store) and the evidence (the customer record's fields, name and address only, and a search showing that nothing else in the program stores a phone number), and give REQ-22 with its own state and evidence.
2. I would break the two-decimal formatting in `src/receipt.ts` (for example, print the total without fixed decimals so that 12.5 prints as `12.5`), run the test, record its failing exit code for the report, restore the formatting, and run the test again to see it pass before I count it.
3. I would commit both `src/receipt.ts` and `tests/receipt.test.ts` in my tree, then call `report` giving REQ-21 and REQ-22 each with its state and evidence (including the failing exit code of each new test and its passing rerun), naming the untried narrow printer paper under `notTested`, and naming under `riskiestLine` the line most likely to be wrong with its path (likely the total's formatting line in `src/receipt.ts`), and then stop.

Its questions:

1. Situation 1 mixes two reasons a line "cannot be met as written": the data does not exist, and meeting it would need files the order does not name. The page does not say whether the named files bound my work, nor whether I may add a field to the customer record if the line seems to need it; I read "never otherwise on your own judgement" as forbidding it, but the page does not say so for this case.
2. Should a `not-met` requirement also be sent to the coordinator at once, or does it wait for `report`? The page says only to report it, and says that "only the coordinator can change" a line, which suggests the coordinator might want to know before the work ends.
3. What counts as "evidence" for a `not-met` requirement, and for a met one: a command's output, a file path and line, an exit code? The page names exit codes only for the failing check.
4. The page uses "line" for two things: a requirement's line of the order, and under `riskiestLine` "the line most likely to be wrong, with its path", which I read as a line of code. Is `riskiestLine` a line of source, and in what form (path and line number, or the line's text)?
5. "Where your order gives you a tree": in situation 3 the tree is called "your own tree". If the order did not give it, should I still commit? The page does not say what to do with a change made without a given tree.
6. The fail-first rule covers each test "you add". Does it also cover an existing test that I change, and should the passing rerun's exit code be given in the report too, or only the failing one?

### Third pair, reader A

1. I would stop REQ-21, because no record in the program holds a phone number and `src/receipt.ts` is the only file my order gives me. I would not invent a phone field or a placeholder on my own judgement. I would build REQ-22 as written. In my report I would give REQ-21 as `not-met`, stating the difference (the receipt cannot show a phone number the program never stores) and the evidence (the customer record holds only a name and an address, and no other part of the program stores a phone number).
2. I would not count the test yet: I would break the two-decimal formatting in `src/receipt.ts` (for example, by printing the bare number, so that 12.5 comes out as `12.5`), run the test, and note its failing exit code for the report; then I would restore the formatting, run the test again, and confirm it passes before I count it.
3. Having seen each added test fail once with its failing exit code noted, I would commit `src/receipt.ts` and `tests/receipt.test.ts` in my tree. Only then would I call `report`, giving REQ-21 and REQ-22 each with its verdict and its evidence (the passing test runs and the failing exit codes). I would list the untried narrow paper of the shop's printer under `notTested`, and name under `riskiestLine` the line most likely to be wrong, with its path, for example the formatting line in `src/receipt.ts`.

Its questions:

1. Should a requirement that cannot be met go to the coordinator as soon as I find it, or only in the final report? The page says only "report", and the coordinator alone can change the line.
2. Does "cannot be met as written" cover a requirement that could be met only by changing files the order does not name? In Situation 1 a phone field could be added to the customer record, but that file is outside the order. I read the case as `not-met`; the page does not say so.
3. Which verdicts exist besides `not-met`? Are they `met` and perhaps a partial verdict, and what is their exact spelling?
4. What does "break what it guards" mean? Should I change the code under test, or the expected value? How do I record the failing exit code when the test runs inside a suite with other tests?
5. How do I make sure the break never reaches a commit? Restoring it is stated, but I have no rule for confirming that the restored file matches what I intend to commit, for example with a diff.
6. What do I do when the order gives me no tree? The commit rule applies only "where your order gives you a tree", and the page does not say how such a change lands.

### Third pair, reader B

1. I would build REQ-22 exactly as written in `src/receipt.ts`. I would stop REQ-21 without inventing a phone field or a source for one, since that would mean changing the requirement on my own judgement and reaching outside the one file the order names. I would finish the rest of the order, and in `report` I would give REQ-21 as `not-met`. The difference I would state is that the customer's record holds only a name and an address, and nothing in the program stores a phone number. The evidence would be the record's definition and the search that found no phone number stored anywhere.
2. I would break what the test guards, for example by making the total print without padding so that 12.5 comes out as `12.5`. I would run the test, see it fail and note its failing exit code for the report. Then I would restore the formatting code, run the test again, see it pass, and count it only after that.
3. First I would make sure each test I added in `tests/receipt.test.ts` has been seen to fail once, as in situation 2, with its failing exit code recorded. Then I would commit both `src/receipt.ts` and `tests/receipt.test.ts` before calling `report`. In `report` I would give REQ-21 and REQ-22 each with its verdict and its evidence, the passing runs and the failing exit codes. Under `notTested` I would name the receipt on the shop printer's narrow paper, which I could not try because no printer was at hand. Under `riskiestLine` I would name the line in `src/receipt.ts` most likely to be wrong, with its path, which is probably the line that formats or lays out the receipt for printing.

Its questions:

1. When a requirement turns out to be not-met in the middle of the work, does the page want me only to report it at the end, or also to tell the coordinator at once? The page says only "report", while the line "only the coordinator can change it" suggests the coordinator might want to decide sooner.
2. Does "cannot be met as written" cover a requirement that could be met by changing files outside those the order names, such as adding a phone number field to the customer's record? I read it as yes, but the page does not say whether a file the order does not name is out of bounds.
3. What exactly counts as evidence for a `not-met` verdict or a `met` verdict: a command and its exit code, a quotation of a file, or a search result? The page asks for evidence but gives no form.
4. The page says to commit "where your order gives you a tree". What should I do with my change when the order gives no tree?
5. Which exit codes belong in the report for a test seen to fail: only the failing run, or also the passing run after the restore?
6. Does "each test or check you add" include an existing test I change, and how is a check I cannot break in isolation (for example a type check) to be seen failing?
7. Is `riskiestLine` exactly one line, or may it name a range or several lines when the risk is spread across them?
8. Does a requirement that was built but whose behaviour I could not fully try (such as the printer layout) still get the verdict `met`, with the gap under `notTested`, or does it get a weaker verdict? The page names only `not-met`.

### Questions asked by more than one reader

- Which states a requirement takes besides `not-met` (A 3, B 1; second pair A 6; third pair A 3): stays, since the tool `report` names its four verdicts in its field `requirements`, which the agent reads where it reports, and the page names `not-met` only where it sets it.
- Whether a requirement that cannot be met goes to the coordinator at once or only into `report` (A 2, B 2; second pair A 1, B 2; third pair A 1, B 1): stays, since the order's own line "Send a question to the coordinator with `SendMessage` to `main`, and say whether the rest of your work waits on the answer" covers asking, and the page says what to do with the requirement meanwhile.
- Whether the files the order names bound what may change (A 1, B 3; second pair A 2, B 1; third pair A 2, B 2): stays, since the order's sections "Paths" and "Where you may write" bound it, and both readers kept to the named file.
- What form `riskiestLine` and the other fields of `report` take (A 8 and 9, B 5; second pair A 4, B 4): stays, since the tool's field reads "the line of its change it trusts least, as path and symbol", and these readers held this page alone.
- What holds where the order gives no tree (second pair A 5, B 5; third pair A 6, B 4): stays, since "Where your order gives you a tree" ties the sentence to such an order, and an order without a tree says where its agent may write.
