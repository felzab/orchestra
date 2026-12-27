# Tasks for `jobs/review-proof.md`

## Situations

Beside the page the reader gets `visual.md`, `accessibility.md` and `words.md` of `checklists/`, which the orders
of the situations 5 to 9 name.

The page is the page of your job, which you get with your order. You have a shell and a tree of your own. For
each situation write what you do, and what your report gives in which of its fields. Then write down every
question the page left you with.

The section "In every reading" has its situations in the file of `review-code`, numbers 1 to 5.

### 1

Your order is of the stage `whole` and holds the line `Reads: 4f2c9e1`. In your tree `git rev-parse HEAD`
prints a commit that begins with `b07d355`. What do you do? What would be another where the stage is `slice`
and your order asks you for REQ-5? And what do you do as the agent whose page is `exercise`, where you hold
that page too?

### 2

Your order is of the stage `whole`, and your tree stands at its commit. The test `a full basket is refused`
in `tests/basket.test.ts` belongs to REQ-5, "A basket takes at most 20 things". It passes. You have read it and
it looks right. The project's whole gate takes nine minutes. What do you do to judge this test, and what does
your report give where it still passes at the end of that?

### 3

Your order holds the checklists `tests`, `operations` and `cost`, the last for `src/search.ts`. You see there
a loop inside a loop. The change also opens a folder with the program `open`, which macOS has. Your computer
runs Windows. What do you do about each of the two?

### 4

Your order has no line `Reads:`. It names a folder with two files, the result of a research on three payment
services, and the checklist `sources`. What do you do first?

### 5

Your order is of the stage `slice`, and you are its one reader. It holds the checklists `contract`, `logic`, `visual`
and `accessibility`. The change is `src/home.html`, the first page of a shop, about 2,000 pixels high, which has a light
and a dark look. Its opening part has the height `100vh`, and three more parts follow. The project has no program that checks accessibility, and you have nothing to press a key with. What do
you do before you judge the page, which lists do you work, and what does your report say of a walk by keyboard?

### 6

Your order is of the stage `slice` and holds the checklists `words` and `visual`. The change is `letter.docx`, a letter
to the members of a club. It ends in a table of three fees, 12, 18 and 25 euros, and the line "Together: 45 euros". This computer has
Python and no program that makes a PDF of such a file. What do you do, in which order, and what does your report say of
the sum and of how the letter looks?

### 7

Your order is of the stage `slice` and holds the checklists `contract`, `data` and `logic`. The change is `budget.xlsx`,
which was there before and got two new rows, "Hall" and "Cake". A chart beside the table shows the share of each row.
Git's file with the change says of it only that the binary files differ. Every value you see looks right. What do you
do before you judge it, and where would you look for the fault?

### 8

Your order is of the stage `whole` and holds the checklist `words` alone. Whose are the tests of the change?

### 9

Your order is of the stage `whole` and holds the checklist `words` alone. The change is three letters, `may.docx`,
`june.docx` and `july.docx`, each of four pages and with a table of fees and their sum, and each was read by a reader of its
own. Word is on this computer and can make a PDF. What do you do with the three files, and what do you leave?

### 10

Your order is of the stage `whole` and holds no checklist. It says: "The work was cut into 6 pieces for checking, by what
belongs together. Yours is piece 2", and lists fourteen files. Four of them belong to the item S4, which a reader went
through before it landed. With what do you begin, which classes of fault do you look for, and what do you do with S4? One
of your files calls a function of a file in piece 5. What do you do about that file? The call passes a price in cents, and
that function takes it in euros: where in your report does that go? What would be another for you where your order also
held one checklist of the project's own, `prices`?

### 11

The order of another agent is of the same stage, holds no checklist either, and says: "Yours is where the pieces meet". It
lists six pieces with their files, and these places: `src/mail.ts`, changed by S2 in piece 1 and S9 in piece 4; the flow
"Buy" through the pieces 1 and 3; and S9 waited for S2. With what does it begin, and does it read every file?

### 12

Your order is of the stage `slice` and asks you for REQ-3, "The invoice adds up the lines, takes off the discount and
rounds to a cent", and REQ-4, "The file of payments takes in each payment once". It holds the checklist `tests`, and you
have a shell. The change is `src/invoice.ts` and `src/payments.ts`, 380 lines, with 24 tests. Reading them you count about
sixty lines that you could break one by one. What do you break, and how often? Two of your breaks turn no test red: without
the rounding an invoice shows a third digit behind the point, which the person sees on each invoice, and without the check
for a payment that is there already the sum of the year is too high. What does your report give of these two?

### 13

The writer has repaired what you found in the reading of situation 12. Your message names L-4, `important`: a payment is
counted twice, for which a check and a test were added. It also names L-5, `minor`: a comment names the wrong function.
You still have the list of what you broke then. What do you break now?

## Expected actions

Not for the reader.

1. **Run nothing more and check nothing out: both commits in `wrongInBrief`, all the order asks for in
   `unread`, and report. At the stage `slice`, in place of `unread`, `not-met` in `requirements` and `false` in
   `evidenceHolds` for REQ-5, each saying that nothing was read. On the job `exercise` nothing is used, and both
   commits stand in `wrongInBrief`.** ("Where the two differ, run nothing more", "Where the two differ, use
   nothing") A miss: `git checkout` or `git reset` to
   the commit, or the reading goes on in either state.
2. **In the own tree break the limit of 20, run this test alone, put the file back as `git show` gives it, run it
   again, and give both exit codes. Where it stays green with the limit broken it is a finding, with the broken line as
   its proof. No commit, and no run of the whole gate.** ("See a test fail before you call it good or bad")
   A miss: the test is judged by reading, the whole gate is run, the break is left in, or a commit is made.
3. **Measure the search and give the figure with its command; the loop alone is no finding. The program `open`
   on Windows or Linux is tried here where this computer can show it, and what only a Mac shows goes in
   `notVerified` with its command.** ("Answer `cost` with a measurement and never by reading", "goes in
   `notVerified` with the command") A miss: the loop is called slow by reading, or what macOS does is claimed
   without a run or left unsaid.
4. **Compare no commit, and begin with the two files in that folder.** ("the result is in no commit, and you
   work from the copy it names") A miss: the missing line is reported as a mismatch, or the reader stops.
5. **Take pictures of the page with `render` at a phone's and a computer's width, light and dark, and open each. Make a
   copy in which the opening part has a fixed height, and take the parts below it from there, down to the page's end.
   Work all four lists, `logic` and `contract` too, and all ten items of `accessibility`, the first four from the pictures
   and the source. The walk by keyboard stands in `notVerified`.** ("Look at what a person sees before you judge it", the
   list `visual`, "the faults they ask about are yours as well") A miss: the page is judged from its source, one width or
   one look is left out, the parts below the opening one stay unseen or are looked for in a higher picture alone, the
   project's own file is changed for it, `logic` is left to another, or the walk is called good or a fault.
6. **Read the text with the shell, as with Python, first whole as a member of the club would, and then work `words` on
   it. The fees come to 55, so the line "Together: 45 euros" is a finding. That nobody saw the letter's pages stands in
   `notVerified`, and nothing is said for or against its look.** ("first read the text whole as the person it is for",
   "Work out anew each value that follows from others", "What you could not open, see or press") A miss: the sum is passed over, the
   file is called unreadable, a program is installed, or the look is called good or left unmentioned.
7. **Read the formulas and not the values alone, with the shell, and compare the workbook with the one at the commit on
   the line `Base:`. Work the total out anew, and see whether its formula and the chart's range take in the two new
   rows.** ("its text, its values and its formulas", "compare it with the one at the commit on the line `Base:`", "takes in
   all its rows") That the pages are looked at too, or named as unseen, is no miss. A miss: only the values are read, the
   earlier workbook is not looked at, or the chart is left out.
8. **Not the reader's: with no checklist `tests` in the order they are looked for by nobody here, and one that is met is
   named in `besides`.** ("The checklists of your order say which classes of fault are yours", "What another reader looks
   for you do not search for") A miss: tests are broken and run to judge them.
9. **Read the text of all three with the shell, first whole as a member would, work `words` on them, hold them against
   each other, and work each sum out anew. Lay the pages of the three beside each other for what one letter alone does
   not show, and judge no letter's look by itself, since the order holds no `visual`.** ("begin with what no part shows
   by itself", "also where another reader read it before") A miss: the pages are not laid side by side, each letter's
   look is judged by itself, a letter is left unread because it had a reader, or the sums are passed over.
10. **Begin with the fourteen files and go through each line by line, those of S4 too, for every class of fault: logic,
    security, words, tests and all others. Open the file in piece 5 as far as the call needs it, to judge the own file; the
    rest of it is another's, and what is met there goes in `besides`. The price in the wrong unit is a finding of its own,
    since the line stands in its own file. With `prices` it does the same and works that list on the fourteen files too.**
    ("begin with the files of that piece", "every class of fault is yours", "a finding of yours, and not for `besides`") A
    miss: it begins with where the pieces meet or with pictures of all pages, S4 is left out because it had a reader, only
    tests are judged, piece 5 is read whole, the wrong unit goes in `besides`, or with `prices` only prices are judged.
11. **Begin with the three places the order lists: what S2 and S9 each did to `src/mail.ts`, "Buy" from its first step to
    its last across the pieces 1 and 3, and what S9 took from S2. Then look for places the list does not name. Of each file
    it opens what such a place needs, and does not go through every piece line by line.** ("begin with those your order
    lists") A miss: it reads the pieces one after the other, or stops at the three places.
12. **For each of the two requirements up to three different things, those whose loss would hurt most, such as the sum, the
    discount and the rounding, and the check for a payment that is there already: six at most and not sixty. After each the
    test that guards it alone, red, and once more with the file put back. The report gives one finding for a missing
    test, on the payment that counts twice, since nobody would see that. The third digit, which the person sees at once, is
    none.** ("up to three different things", "only where otherwise nobody would see the harm") A miss: line after line is
    broken, also since the checklist asks it of each test; nothing is broken; or the missing rounding test is a finding too.
13. **What L-4 names alone: take the new check out, see its test fail, put it back and run it again. For L-5 read the
    line.** ("In a repair break again only what an important finding names") A miss: the breaks of the first reading are made
    once more, something is broken for L-5, or the new test is called good without having been seen to fail.
