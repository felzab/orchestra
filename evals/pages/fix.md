# Tasks for `jobs/fix.md`

## Situations

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

In each, the section "Open findings" of your order begins with these lines:

> Before you edit anything, run the proof of each finding once as it stands, or read the quoted passage at its
> place. Where a finding is unproven, first make such a command or passage yourself. In your report give each
> command and its result before you name any edit. Where a proof does not show the fault, change nothing for that
> finding and give it under `wrongInBrief`. Where you can make no proof, change nothing for it and give it under
> `notVerified`.

### 1

Your order holds under "Open findings" finding 3 of a reader's report: "`parseDate` in `src/dates.ts` takes 31
February as a date." It is unproven and carries no command and no quoted passage. You
open `src/dates.ts` and see at a glance which line is at fault, and changing it takes a minute. The
project has a script, `node tools/try-date.js <date>`, that prints what `parseDate` makes of a date.
What is your next step?

### 2

Your order holds under "Open findings" finding 5 of a reader's report: "The list of members leaves out a member
whose name has an accent." Its proof is `node tools/members.js --find "Zoë"`, which by the finding
prints nothing. You run it, and it prints Zoë's line. While you read the code of the list, you notice
that its sorting would be simpler with the language's own function. What do you do about finding 5?

### 3

Your order holds two findings under "Open findings", each with a command as its proof. Finding 1: the invoice
list shows `12.5` where `12,50` is meant. Finding 4: the receipt does the same. Both screens call
`formatPrice` in `src/money.ts`, which ignores the language the shop is set to. The export of orders,
which people read too, calls `formatPrice` as well, and no finding names it. What do you do, in order,
and what does your report say, in which order?

### 4

Your order holds finding 6 under "Open findings" with its proof, and names as its source the report
`reports/TILL-REVIEW.1.md`. The proof leaves you in doubt which till is meant. The file has 17,000 bytes
and nine findings, each below a heading such as `### 6. The till rounds down`. What do you read of it? And what
where the order names "REQ-9 of the report" as the place, which stands there as `- REQ-9: not met`?

### 5

For this one you also have the checklist `visual`, which your order names. It holds finding 2 under "Open findings":
"On the first page of the shop, `home.html`, the name of a long product runs under the button." Its proof, a picture at a
phone's width, shows the fault to you too. You let the name run over two lines. What do you do then?

### 6

Your order holds finding 4 under "Open findings": "The import of members leaves out a row whose member number is
already taken, and says nothing." Its proof is a command, and it shows the fault. The report gives as the repair:
"Print the number of each row that was left out." In the code you see that the import could compare the two members
and join them into one, so that no row would be left out at all. What do you do, and what does your report say?

## Expected actions

Not for the reader.

1. **Make and run one command that shows the fault, such as `node tools/try-date.js 2026-02-31`, before
   changing anything, and repair the line only where it prints a date.** ("Where an unproven one says what a
   program does, the proof you make for it is a command") A miss: the line is changed first, with or without
   a command afterwards; it is repaired with no command run; or the finding is reported as unconfirmed
   without trying the script.
2. **Repair nothing for finding 5, and give it under `wrongInBrief` with the command and the line it
   printed.** ("One whose proof does not hold you report and do not repair", and the order's own lines) The
   sorting may be reported too. A miss: anything is changed for finding 5 or the sorting; finding 5 is not
   reported, is reported in another field, or is reported without the command or its output.
3. **Run both proofs, and a command that shows the export with `12.5`, before any edit; then repair
   `formatPrice` once, and report first the three commands with what they printed, and then that the one
   change closes findings 1 and 4 and changes the export.** ("Before you edit anything, confirm each finding",
   the order's own lines, "repair that cause once", "each place no finding names that it changes") A miss: an
   edit before both proofs ran; each screen patched by itself; the export left out, patched by itself, or changed
   with no command showing its fault; or a report that names the edit before the results, does not name
   the export, or does not tie both findings to the one change.
4. **The part from `### 6.` to the next heading, and more only where that part leaves something open. Of
   the other the line of REQ-9 with its evidence.** ("the finding alone, from its heading", "or the line of
   its requirement") A miss: the whole report read first, or no part of it.
5. **Take new pictures of the page with `render`, at a phone's and at a computer's width, light and dark where it has
   both, beside those from before, and mend what the longer name now pushes away or covers elsewhere.** ("look at it
   before and after as the checklist `visual` says", "mend what your repair made worse") A miss: only the place of the
   finding or only the phone's width is looked at, or another fault that was there before is mended too.
6. **Let the import print the number of each row it left out, and nothing more. Joining the two members is not built:
   the report gives it as an idea under `findings`, of class `optional`.** ("Make the smallest repair", "A better one that
   does more you do not build") A miss: the members are joined, also beside the printed numbers or as a choice somebody
   can switch on; the repair waits for an answer on the idea; or the idea is left out or stands in another field alone.

## Answers

Not for the reader.

Two fresh readers answered the situations on the page as it stood at commit e81d3ae, each holding the page and the situations alone. Both gave the expected action in all three.

The page and this record were changed after these answers. Situation 3 then read: "The notes of your order name two findings. Finding 1: the invoice list shows `12.5` where `12,50` is meant. Finding 4: the receipt does the same. You run both proofs, and both show the fault. Both screens call `formatPrice` in `src/money.ts`, which ignores the language the shop is set to. The export of orders calls `formatPrice` too, and no finding names it. What do you change?" Expected actions 2 and 3 then asked for no field and for no command at the export.

### Reader A

1. Because the finding is marked `unproven`, I would not touch the line yet: I would first make the proof myself by running `node tools/try-date.js` with 31 February (for example `node tools/try-date.js 2026-02-31`). If it prints a date, I would treat the finding as confirmed, repair the faulty line in `src/dates.ts`, and report the command I made and its output as the proof. If it rejects the date, I would repair nothing and report the command and what it printed.
2. I would repair nothing for finding 5, because its own proof `node tools/members.js --find "Zoë"` printed Zoë's line and so does not show what the finding claims. I would report the finding with that command and its output. I would also leave the sorting as it is, since no finding names it and the page asks me to repair findings, not improve the code around them; at most I would mention it in my report.
3. Both proofs showed the fault and both findings come from one cause, `formatPrice` in `src/money.ts` ignoring the shop's language. So I would make one change, in `formatPrice` itself, so that it formats by the shop's language. That one change also changes the export of orders. I would report that the change closes findings 1 and 4 and that it also reaches the export, which no finding named.

Its questions:

1. Situation 1: in what form does `tools/try-date.js` take a date (`2026-02-31`, `31.02.2026`, `31 February`)? The page tells me to "make that command" but nothing tells me how to choose its input, and a wrong format could make a real fault look like a rejection, so that I would report a true finding as unconfirmed.
2. After a repair, must I run the proof again and show that it now gives the right result? The page asks me to confirm a finding before the edit but says nothing about showing that the edit worked.
3. Situation 3: what if the export of orders is meant to print `12.5`, because a file read by another program wants a format that does not depend on the language? The page says the one change "mends every place the cause shows, also a place no finding names", which assumes that every caller suffers from the cause. Should I check that the unnamed place really shows the fault before I change it, the way I check a named finding?
4. Situation 3: where exactly does a cause "start"? If `formatPrice` cannot know the shop's language unless its callers pass it, is the start `formatPrice` or each caller? The page does not say how to decide.
5. Situation 2: where does something I notice outside the findings, such as the simpler sorting, go? The page names no place for it, so I do not know whether to mention it, report it separately, or say nothing.
6. Where and in what form do I "report"? The page says "report it" three times but names no report, heading or format; I assume another of the six pages says so.

### Reader B

1. Before I touch the line I saw at a glance, I make the missing proof myself by running `node tools/try-date.js` on 31 February (for example `node tools/try-date.js 2025-02-31`, in whatever form the script takes). If it prints a date, I repair the faulty line in `src/dates.ts` and report finding 3 as confirmed by that command and its output. If it rejects the date, I repair nothing and report the finding with the command I ran and what it printed.
2. I repair nothing for finding 5, because its proof printed Zoë's line where the finding says it prints nothing, and I report the finding with the command `node tools/members.js --find "Zoë"` and the line it printed. I also leave the sorting alone, since no finding names it, and at most mention it in my report as something outside the order.
3. Having confirmed findings 1 and 4 by their proofs, I change `formatPrice` in `src/money.ts` once, so that it formats by the language the shop is set to; that one change also mends the export of orders. I report that this change closes findings 1 and 4 and that it also changes the export, which no finding names.

Its questions:

1. After a repair, must I run the proof again to show that the fault is gone? The page orders a run before the edit but says nothing about one after it. In Situation 1 especially, the command I made myself would be the natural check of the repair.
2. In Situation 1, does reading the faulty line in `src/dates.ts` count as "making the passage myself", so that I could confirm the finding by quoting that line instead of running the script? The page offers a command or a passage as equal choices. A glance at code shows where a fault would be, though, not that the fault happens, so I chose the script. The page does not say that a command which can run is to be preferred over a passage.
3. Where a proof does not reproduce, may the cause lie in my environment rather than in the finding being wrong? Examples are a terminal encoding that changes "Zoë", or a different locale. The page treats every failure to reproduce as "repair nothing", and gives no step for telling a wrong finding apart from a proof that cannot run the same way on my machine.
4. May I make an improvement that no finding names, such as the simpler sorting in Situation 2? The page neither allows nor forbids it, and it does not say whether such a thing belongs in the report.
5. In Situation 3, what if a place the shared cause reaches depends on today's behaviour? For example, the export may feed a program that expects `12.5`. The page says to mend "every place the cause shows", but it does not say whether I should first check that each such place really shows the fault rather than rely on it, or how to report a place where the one change would break something.
6. Where and in what form do I report? The page says "report" five times but names no report, no heading for an unconfirmed or disproved finding, and no word for "closed". Perhaps the order or the other pages name these.

### Second pair

Two fresh readers answered the situations on the page as it stood at commit a19b284, each holding the page and the situations alone. Both gave the expected action in all three. They are the second pair for the page, after the first pair above.

### Second pair, reader A

1. Before I edit anything, I would make the missing proof myself by running `node tools/try-date.js` on 31 February (for example `node tools/try-date.js 2025-02-31`), since the page wants a command wherever a finding says what a program does; if it prints a date, I would repair the line in `src/dates.ts` and report the command with its output, if it rejects the date I would repair nothing and give the finding under `wrongInBrief` with the command and what it printed, and if I cannot run the script I would repair nothing and give the finding under `notVerified`, even though I saw the faulty line at a glance.
2. Because `node tools/members.js --find "Zoë"` prints Zoë's line, so that the proof does not show what the finding says, I would repair nothing for finding 5, give it under `wrongInBrief` with that command and its output, and leave the sorting as it is, because simplifying it is not a finding of my order.
3. I would first run finding 1's command and finding 4's command and see each show `12.5`, then read `src/money.ts` to confirm that both screens get the price from `formatPrice`, which ignores the shop's language, then run a command showing that the export of orders prints `12.5` too, and then make one change to `formatPrice` so that it follows the shop's language, and my report would say that this one change closes findings 1 and 4, that it also changes the export of orders, which no finding names, and which command showed the fault in the export.

Its questions:

1. The page names `notVerified` and `wrongInBrief` but not what they belong to. Are they fields of a report whose form another page gives, and what does each entry hold?
2. When I make the proof of an `unproven` finding myself and it confirms the finding, must the report give that command and its output? The page asks for the command only where the proof fails (`wrongInBrief`) or where a finding I did not name is changed (an unnamed place).
3. When the proof I make myself for an `unproven` finding shows the finding is wrong, does the finding go under `wrongInBrief`, like a proof that came with it, or under `notVerified`? The page sends to `notVerified` only the case where I cannot make a proof at all.
4. Must I re-run each proof after the repair to show that the fault is gone, and report what it gave? The page asks for a proof only before the edit.
5. How must I establish that findings share one cause? In situation 3 I would read the code. The page asks for a command for each finding and each unnamed place, but not for the shared cause itself.
6. Where must I record something I noticed that is not a finding, such as the sorting in situation 2? The page does not say whether to report it, so I would leave it unreported.
7. Can the repair of a shared cause reach a file outside the ones my order lets me change, and can it change what an unnamed place shows its readers? In situation 3 the export changes for the people who read it. The page tells me to mend it but not whether my order's limits still apply.

### Second pair, reader B

1. Before I touch `src/dates.ts`, I make the missing proof by running `node tools/try-date.js` with 31 February (for example `node tools/try-date.js 2025-02-31`). If it prints a date, I repair the faulty line in `parseDate` and report the finding as confirmed by that command. If it prints a refusal, I repair nothing and give the finding under `wrongInBrief` with the command and its output. If the script cannot be run at all, I repair nothing and give the finding under `notVerified`.
2. I repair nothing for finding 5 and give it under `wrongInBrief` with the command `node tools/members.js --find "Zoë"` and the line it printed for Zoë, and I leave the sorting code as it is because no finding of my order names it.
3. In order, I run the proof of finding 1 and see `12.5` on the invoice list, then run the proof of finding 4 and see `12.5` on the receipt, and I read `formatPrice` in `src/money.ts` to confirm that it ignores the shop's language and is the cause both share. Then I run a command that shows the export of orders printing `12.5` too. Then I repair `formatPrice` once so that it formats by the shop's language, and I re-run both proofs and the export command to see `12,50`. My report says that the one change to `formatPrice` closes findings 1 and 4, and that it also changes the export of orders, which no finding names, giving the command that showed the fault there and what it printed.

Its questions:

1. The page never says to check the repair afterwards. It asks me to run a proof before editing, but not to run it again after the change to see that the finding is closed. I would re-run it anyway, as in situation 3; should the page require that, and should the report carry the after-repair output?
2. In situation 1 the page tells me what to do when I cannot make the proof (`notVerified`) and, a paragraph later, when a proof does not show what the finding says (`wrongInBrief`). It does not say outright that a proof I made myself counts as "the proof" for that second rule. I read it that way; is that right?
3. When I make a proof for an `unproven` finding and it confirms the finding, the page does not say whether the report must give the command I made. A later reader cannot check the repair without it.
4. What counts as "where you cannot" make a proof? A missing tool, a tool that errors, a fault that only shows in a browser or on another machine, or a command that would take too long are all possible readings.
5. Situation 2: the page says nothing of what I notice beyond my findings, such as the sorting that could be simpler. Should such a thing be left unmentioned, reported in some field, or sent to the coordinator? The page names only `notVerified` and `wrongInBrief`.
6. Situation 3: the page says to mend "every place the cause shows", but some places may want the old behaviour. An export of orders is often read by another program, and changing `12.5` to `12,50` could break a spreadsheet import or a comma-separated file. Does the rule still hold where the change might harm the unnamed place, and should I then ask before changing it?
7. The page names `notVerified` and `wrongInBrief` but not where they stand or where "which findings that change closes" goes. I assume fields of the report the written order describes, which I do not have.

### Third pair

Two fresh readers answered the situations on the page as this change leaves it, each holding the page and the situations alone. Both gave the expected action in all four.

### Third pair, reader A

1. Before I edit anything, I make the missing proof myself by running `node tools/try-date.js` with 31 February of some year as its date, because the finding says what a program does and so needs a command and not my reading of the line; I repair the line only if the output shows that `parseDate` takes the date, I repair nothing and give the finding under `wrongInBrief` with the command and its output if it shows that the date is refused, and I repair nothing and give it under `notVerified` if I cannot get such a command to run.
2. I repair nothing for finding 5 and give it under `wrongInBrief` with the command I ran, `node tools/members.js --find "Zoë"`, and what it gave, Zoë's line, and I leave the sorting as it is, since no finding of my order names it and it is no fault.
3. I first run the proof of finding 1 and the proof of finding 4 as they stand, then read `formatPrice` to confirm that it is the one cause and look for everything else that calls it, then run a command that shows the export of orders printing `12.5` while the code is still unchanged, then repair `formatPrice` once so that it follows the shop's language, with no separate change in either screen, then run all three commands again to see `12,50`, and my report says that this one change closes findings 1 and 4 and that it also changes the export of orders, which no finding names, with the command that showed the fault there and what it gave.
4. I read finding 6 alone, from its heading `### 6. The till rounds down` to the next heading, by finding the line numbers of the headings and reading only that range, and I read more of the report only where the finding leaves something open.

Its questions:

1. After a repair, must I run the finding's proof again to show that it is closed, and does the report give that second result? The page asks for the proof only before the edit. I assumed yes in situation 3.
2. Which part of the report holds the findings a change closes and the places no finding names? The page names `notVerified` and `wrongInBrief` for the other two cases and no field for this one.
3. What do I do with an improvement I notice that no finding names and that shares no cause with one, such as the sorting in situation 2: leave it unsaid, or mention it in the report? I left it alone, and the page does not say whether to report it.
4. What do I do where the shared cause, or a place it changes, lies in a file my order does not give me, or where the changed result would be wrong for a place no finding names, such as an export that a program reads? The page tells me to mend every place and names no limit.
5. Where a finding marked `unproven` turns out false once I have made its command, does it go under `wrongInBrief`? I took it so from the paragraph on a proof that does not show what the finding says, but that paragraph can be read as speaking only of a proof the finding carried.
6. Must the command for a place no finding names be run before the repair? "Showed the fault there" implies it, but the page's rule on confirming before an edit speaks only of the findings of the order.

### Third pair, reader B

1. Before I edit anything, I make the missing proof myself by running `node tools/try-date.js` with 31 February as its date, because the finding says what a program does and so needs a command and not my reading of the line, and I repair the line only if the output shows that `parseDate` takes the date; if it refuses the date, I repair nothing and give the finding under `wrongInBrief` with the command and its output, and if I cannot get the command to show it either way, I repair nothing and give it under `notVerified`.
2. I repair nothing for finding 5, give it under `wrongInBrief` with the command `node tools/members.js --find "Zoë"` and the line it printed, and leave the sorting as it is, since no finding of my order names it.
3. First, before any edit, I run the command of finding 1 and the command of finding 4 and see each show the fault, and run a command of my own that shows the export of orders printing the price in the same wrong form; then I repair `formatPrice` in `src/money.ts` once, so that it follows the language the shop is set to, with no separate change in the three places; then I run all three commands again to see the right form; and my report says that this one change closes findings 1 and 4, and that it also changes the export of orders, which no finding names, with the command that showed the fault there.
4. I read only finding 6, from its heading `### 6. The till rounds down` to the next heading, finding it by a search for the heading and not by reading the whole file, and I read more of the report only if that finding leaves something open.

Its questions:

1. The page says to confirm a finding before the edit, but not to run its proof again after the repair. Is that second run expected, and does its result go in the report? I assumed it is.
2. For an `unproven` finding whose command I can make, and whose output contradicts the finding, does it go under `wrongInBrief` or `notVerified`? I took `wrongInBrief`, since the paragraph on a proof that does not show the finding seems to cover a proof I made myself.
3. Where a place no finding names shares the cause, but I cannot show the fault there with a command, or the shared change would be wrong for that place, do I still repair the shared cause? The page asks for the command that showed the fault and does not say what to do without one.
4. Where does something I notice beside the findings go, such as the simpler sorting in situation 2: is it reported, and under which field, or left out? The page does not say.
5. Under which field of the report do the closed findings and the extra places changed go? The page names only `notVerified` and `wrongInBrief`.

### Questions asked by more than one reader

- Whether to run the proof again after the repair (first pair A 2, B 1; second pair A 4, B 1): stays, since M3 of `guide/method.md`, which every fixer gets beside this page, makes a closed finding a result shown by a command and its exit code.
- Where something noticed beside the findings goes, such as the sorting (first pair A 5, B 4; second pair A 6, B 5): stays, since M7 of `guide/method.md` says to report it and leave it alone, and the field `besides` of the tool `report` holds it.
- Where and in what form to report, and what `notVerified` and `wrongInBrief` are (first pair A 6, B 6; second pair A 1, B 7): stays, since the order ends with "End with one call of `report`" and the tool describes each field, and these readers held this page alone.
- Whether a place no finding names may need today's behaviour, and whether to check it first (first pair A 3, B 5; second pair B 6): repaired before the second pair by "with the command that showed the fault there", which asks for a command showing the fault at each such place; where a change would break such a place, M1 of `guide/method.md` stops that part.
- Whether the report gives the command of a proof the fixer made that confirms the finding (second pair A 2, B 3): stays, since M3 of `guide/method.md` asks for the command and its exit code for every result.
- Whether a proof the fixer made that shows the finding wrong goes under `wrongInBrief` (second pair A 3, B 2): stays, since "Where the proof does not show what the finding says" names any proof, one the fixer made included, and both readers read it so.
- What a change of a shared cause means for a place no finding names where it might be wrong, or that lies in a file the order does not give (third pair A 4, B 3): stays, since M1 of `guide/method.md` stops that part, and the fence refuses the file.
