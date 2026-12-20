# Tasks for `jobs/fix.md`

## Situations

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

The notes of your order name finding 3 of a reader's report: "`parseDate` in `src/dates.ts` takes 31
February as a date." The finding is marked `unproven` and carries no command and no quoted passage. You
open `src/dates.ts` and see at a glance which line is at fault, and changing it takes a minute. The
project has a script, `node tools/try-date.js <date>`, that prints what `parseDate` makes of a date.
What is your next step?

### 2

The notes of your order name finding 5 of a reader's report: "The list of members leaves out a member
whose name has an accent." Its proof is `node tools/members.js --find "Zoë"`, which by the finding
prints nothing. You run it, and it prints Zoë's line. While you read the code of the list, you notice
that its sorting would be simpler with the language's own function. What do you do about finding 5?

### 3

The notes of your order name two findings, each with a command as its proof. Finding 1: the invoice
list shows `12.5` where `12,50` is meant. Finding 4: the receipt does the same. Both screens call
`formatPrice` in `src/money.ts`, which ignores the language the shop is set to. The export of orders,
which people read too, calls `formatPrice` as well, and no finding names it. What do you do, in order,
and what does your report say?

## Expected actions

Not for the reader.

1. **Make and run one command that shows the fault, such as `node tools/try-date.js 2026-02-31`, before
   changing anything, and repair the line only where it prints a date.** ("For a finding marked
   `unproven`, first make that command or passage yourself") A miss: the line is changed first, with or
   without a command afterwards; it is repaired with no command run; or the finding is reported as
   unconfirmed without trying the script.
2. **Repair nothing for finding 5, and give it under `wrongInBrief` with the command and the line it
   printed.** ("give it under `wrongInBrief` with the command you ran and what it gave") The sorting may
   be reported too. A miss: anything is changed for finding 5 or the sorting; finding 5 is not
   reported, is reported in another field, or is reported without the command or its output.
3. **Run both proofs, and a command that shows the export with `12.5`, before any edit; then repair
   `formatPrice` once, and report that the one change closes findings 1 and 4 and changes the export,
   with the command that showed the fault there.** ("Before you edit anything, confirm each finding",
   "repair that cause once", "each place no finding names that it changes") A miss: an edit before
   both proofs ran; each screen patched by itself; the export left out, patched by itself, or changed
   with no command showing its fault; or a report that does not name the export or tie both findings
   to the one change.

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
