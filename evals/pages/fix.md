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
