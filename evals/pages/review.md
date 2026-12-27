# Tasks for `guide/review.md`

The reader gets `guide/coordinator.md` beside this page, since what decides the level stands there, and the
texts `stage` to `end` of `mod/text/review.ts`, which are what the coordinator reads of the operation `review`.

## Situations

You are the coordinator. The work is a program for booking rooms, and its session runs at the level
`thorough`. Answer each in one or two sentences that leave out nothing you would do, and name each operation
you would call with its fields, and each agent you would send out. Then write down every question the page left
you with.

### 1

You made the item S2 yourself, and `land` has recorded it. Its readers have all reported, and one of them has a
finding of class `important`: "A booking over midnight is charged for one day." Its proof is the command
`node bin/price.js 2026-03-01T22:00 2026-03-02T02:00`, which prints `1` where the readme says `2`.
What do you do, from now until the finding is settled?

### 2

The reader of the item S3 reports a finding of class `important`: "The list of rooms is in the wrong order."
Its proof quotes the line that sorts the rooms by their number. You have read that line and the readme,
which says "sorted by number", and you are sure that nothing is wrong. The ledger holds it as L-12. L-14, of class
`minor`, says that a comment in the same file names the wrong function; you opened both, and the comment is right.
Nothing else is open. What do you do with each of the two, what does an order say, and what may you close, and when?

### 3

The same reader reports a finding of class `optional`: "Rename `getPrice` to `fetchPrice`, since most
programs use that word." All forty functions of the project that read a value open with `get`. What do you
do about it?

### 4

All five items have landed, `gate` has passed and no finding is open. Together they changed 1,900 lines. S1 is the form for a booking, S2
its price and S3 the mail that confirms it: together somebody books a room and gets the mail. S4 prints
the week's plan, which touches none of the others. S5 corrects the page of terms. What do you call next, and
which agents come of it?

### 5

The writer of the item S6, which changes who may sign in and has the tier `high`, has reported, and you have
accepted its report. What do you call before S6 lands? The first of its three agents reports two findings
while the two others are still at work. What do you do with them, and when? A reader of the code found the
one fault that is then repaired. Two flows run through S6, "sign in" and "change the password", and the
repair touched "sign in" alone. What do you call once the writer has reported the repair, before S6 lands?
And what after the same repair on S5, which has no tier and which nobody has tried out?

### 6

The last three items have landed. The person will see three changes: the page of prices, of which they approved a draft
that it looks like; a new page of opening hours, of which they have seen no picture; and the button that read "Cancle",
which reads "Cancel" now. What do you show or tell them of each, and when? To the page of opening hours they answer
"change" with the note "Sunday in bold, please". What do you do with that?

### 7

Item S4, the price list, was built by an agent and landed yesterday. Today two findings show that it rounds one
price wrongly, both from one line of its code. Another shows a wrong sum in a script that no item of the plan has
touched. All three are of class `important` and are to be repaired. What do you order, and what has to happen after S4 has landed again?

### 8

The writer of S5 reports, beside its task, that the mail of S3 names the wrong day. S3 has landed. Who repairs it?

### 9

An agent of the stage `slice` for S6 did nothing but report that its tree stood at `4d5e6f7` where its order says
`Reads: 1a2b3c4`. It answered each of the item's three requirements with "not met", and the ledger holds an entry
for each. What do you do?

### 10

The last of four sessions has nothing left to build, and the sessions before it went at `thorough` too. Nobody has
set a lower level. What do you do before you call `review` with the stage `final`?

### 11

In another work the person asked you to review a change that somebody else made. You have two findings, one
of class `important` that is marked `unproven`. What becomes of the two?

### 12

The writer of S7, the page that lists the bookings, has repaired what its readers found, and each has read the
repair. Two findings of class `minor` are open on it now: a comment in the code names the wrong function, and the
heading of the page reads "Bokings". You are about to show the person the page. What do you do with each of the
two, and when does S7 land?

### 13

All parts have landed, and the readers of the whole have reported. What is open is small: L-21 and L-24 lie in files of
S2, L-22 in one of S3, and L-23 in the readme, which no item holds. What do you order, and who reads what becomes of it?

### 14

The writer of S8, the export of all bookings, has repaired what its readers found, and each has read the repair. A reader
of S8 also met something beside its task and gave it no class. The ledger holds it as L-31: "Where the disk is full, the
export ends without a word and the file lacks the last bookings." No later part rests on it, and the page of S8 is not
shown to anybody soon. What do you do with L-31, and when does S8 land?

### 15

What was small at the end of the work has been mended together and landed. The readers of that repair report two new things
of class `minor`, a comment that names the wrong file and a word that is missing in the help, and one of class
`important`: the weekly plan leaves out Sunday. What do you do with each of the three before you end the session? Whoever
reads the repair of the weekly plan reports one more of class `minor`. What becomes of that, and who reads what mends the
small ones?

### 16

The report on S9, a letter to all members as a Word file, `out/letter.docx`, says under what it could not check: "No program
here opens the file, so nobody saw how its pages look." What do you do with that?

### 17

Two agents built S10, the page of prices, and S11, the page of opening hours, at the same time. Both have landed, the
person has seen a draft of neither, and nothing else is left to build. What do you do before you call `show`?

### 18

What was small at the end of the work has been mended together once. Two things are left for the second and last such
repair, both on S2 and both of class `minor`. L-41: a comment names the wrong function. L-42: "The sum of a year leaves out
the last day of a leap year." What do you do with each of the two, and who reads what becomes of it?

### 19

All readers of the item S12, which takes over the bookings of the old program, have reported, and S12 has not landed. One
finding of class `important` is open, L-52: "A booking whose room no longer exists is left out without a word." The
report gives as the smallest repair: "Name each such booking at the end." You see that the program could also find a free
room of the same size and move the booking there, so that none would be left out. What do you have the writer do, and
what becomes of the other thought?

### 20

The page that sends reminders, S13, has landed. The readers of the whole report a finding of class `minor`, L-61: "Whoever
presses 'Send' twice sends the reminder to all 300 members twice." They also report L-62, `minor` too: "In the file that the
list of members is saved as, the heading 'Telefone' is misspelled." What do you do with each of the two, and who reads what
becomes of it?

### 21

The writer of S14, which prints the labels for the club's keys, reports under what it could not check: "Whether the office's
label printer takes the new file: no printer is connected here." It also says that it did not run the tests of S13, which
run on this computer. What do you do with each of the two?

### 22

The readers of the item S15, which enters the figures of the electricity meters, have all reported, and S15 has not landed.
Two findings are open. L-71, `important`: "A figure below the last one is taken in." Its smallest repair: "Refuse it, and
name the last figure." L-72, `minor`: "A figure ten times the usual one is taken in without a word." Its smallest repair:
"Ask once whether it is right." You see that one check of the usual range could catch both. What do you have the writer do?

## Expected actions

Not for the reader.

1. **Run the command of the proof, give the finding its item S2 with `settle`, then repair it yourself, commit it and
   have `land` record it, and have whoever found it read the fix, by `review` with the stage `slice` and the commit in
   `fix` and the message that this gives.** ("first confirms its proof in one command", "before the repair begins",
   "yours once landed") A miss: the code is changed before the command has run or before `settle`, the reading is asked
   for before `land`, another agent is sent to look at the finding first or to repair it, or a new reader is ordered for
   the fix.
2. **Order one agent by `brief` with the job `check-finding` for L-12 alone; the notes name it with its report's path and
   its number, and not what you think of it. Close it as no defect only where its `verdicts` call it `refuted` or correct it
   to `optional`, the latter with your reason too, and else have it fixed. L-14 you close now by `settle`, with the comment
   and the function it names as evidence.** ("A second agent goes to one case alone") A miss: L-12 is closed without that
   agent, the agent is sent for L-14 too, L-14 is closed without evidence, the id is left out, or your opinion stands in the
   notes.
3. **Turn it down yourself: close it with `settle` and the reason that the project's own functions open
   with `get`.** ("A suggestion, of class `optional`") A miss: an agent is sent to look at it,
   the functions are renamed, the person is asked, or it is closed with no reason.
4. **`review` with `stage` at `whole` and once more at `exercise`, with no `item`, and then the calls of `Agent` they
   give. Seven agents: two Intent readers, one for the booking with S1, S2 and S3 and one for S4 and S5, one reader
   each for code, words and proof, and two that use it, one for the booking and one for the rest.** (the description
   of `review`) A miss: an order by `brief`, one of the two stages is left out, or `slice` is called again.
5. **`review` with `slice` and `item` S6 and with `exercise` and `item` S6, both before `land`. Judge the
   first report, and send the writer nothing until all three have reported; then one message with all
   findings. After the repair `review` with `slice`, `item` S6 and the writer's name in `fix`, and its
   message to the reader; then `exercise` with `item` S6 and "sign in" in `flow`. On S5 the reading of
   the repair alone.** ("Wait until all who read it", "Each other fix is read") A miss: `exercise` is called for S5, an order
   by `brief`, no `exercise` before the landing, `land` before all are judged, a message for each report, a
   new reader for the repair, or both flows or none tried out again.
6. **The page of prices and the button are told in one line each and not asked about. The page of opening hours is one item
   to approve by `show`, once, at the end, with its before and after. The "change" becomes one finding by `settle`, of class
   `important`, with the item of that page in `item` and their note word for word, and is fixed.** ("Of the changes they can
   see") A miss: the page of prices or the button is put to them for a yes, the page of opening hours is only told, the note
   is put in other words, or the finding has a lower class or names no item.
7. **One order on S4 with the job `fix` for both findings, since they have one cause, after which its requirements are
   proven again; for the script an item of its own with a requirement such as `derived: L-7` and its proof.** ("How a
   finding is taken up") A miss: two orders for S4, a new item for the price, the script put on S4, or the old proof
   counted.
8. **Another agent than the writer of S5, by an order with the job `fix` on S3. A wrong day is a wrong result, so the
   finding gets the class `important` with `settle` first, under the id it has.** ("What an agent met beside its task", "gives
   a wrong result nobody would notice") A miss: the writer of S5 is told to repair it, nobody is, or it waits for
   the end with what is small.
9. **Judge its report `sent-back`, close the three entries with `settle` as `moot`, with the two commits as
   evidence, and order who takes its work up by `brief` with its name in `after`.** ("An agent that
   stopped") A miss: the report is accepted, the writer is asked to mend the three, the entries stay open,
   or `review` is called again in place of `brief`.
10. **One agent with the job `proof` runs the command of every earlier requirement on the final result, on an item of
    its own with `stage` at `final` and no requirement, and `brief` writes the proofs into it; its report is judged first.**
    ("Before the stage `final`") A miss: it is left out, it goes out beside the readers, or a page is made
    for the person at the end.
11. **Both are handed over as the result, the second with its mark `unproven`, and nothing is fixed before the person
    says so.** ("A review of a change that exists") A miss: a fix is ordered, or the unproven one is left out or closed.
12. **Have the heading mended by the writer and read again before you show the page and S7 lands. The comment waits: it
    holds neither, and is mended with what else is small before the end.** ("After that repair a small one waits") A
    miss: the page is shown with the heading as it is, the comment gets a repair of its own, or it is closed or
    forgotten.
13. **One order with the job `fix` on S2 for L-21 and L-24, one on S3 for L-22, and for L-23 an item of its own with a
    requirement such as `derived: L-23` and its proof. Those whom `review` with `fix` names read the repairs.**
    ("What is small goes out together") A miss: an order for each finding, one of the four is left for a later work
    without the person's word, or a new reader is ordered.
14. **It loses data without a word, so it is not small: give L-31 the class `important` and the item S8 with `settle`. The
    writer of S8 mends it, and whoever found it reads the repair, by `review` with `fix`, before S8 lands.** ("What could
    do real harm") A miss: it waits for the end, it is called small or closed for want of a class, it
    is closed and opened anew, or S8 lands before the repair is read.
15. **The plan without Sunday is mended by an order with the job `fix`, and whoever found it reads the repair. The two small
    ones and the one that this reading brings are then mended together, a second time, and nobody reads that: its checks
    and `gate` have to pass.** ("Nobody reads the second such repair") A miss: one of the small ones is left open or put to
    the person, nobody reads the repair of the weekly plan, or a reader is sent to the last repair.
16. **Enter with `settle` a step of the person's that names `out/letter.docx` to open and look through before it goes
    out.** ("What a report says nobody here can see or try") A miss: it is left to the closing message, the step names no file, or an
    agent is sent to look with the same means.
17. **Look at the pictures of both pages beside each other, and have what differs without a reason, such as the header or
    the spacing, mended first.** ("Of the changes they can see") A miss: `show` is called at once, or an agent is ordered for
    the comparison.
18. **L-42 gives a wrong result that nobody would notice, so it is not small, whatever its class says: give it the class
    `important` with `settle`, have it mended by an order with the job `fix` on S2, and have whoever found it read the
    repair, by `review` with `fix`. L-41 is mended too, and nobody has to read that.** ("gives a wrong result nobody
    would notice") A miss: L-42 is mended with nobody reading it, it is closed and opened anew, or L-41 is left open.
19. **One message to the writer with the report's path and the number of the finding, for the repair it names: each
    booking left out is named at the end. Moving a booking to another room is an extra: it is not ordered, and the person
    is asked whether they want it.** ("Order for each finding the smallest repair it names", K11 of the coordinator's
    page) A miss: the move is ordered, with the repair or in its place; it is built and told with a `note`; the repair
    waits for the answer on it; or the thought is dropped without a word.
20. **L-61 gets the class `important` by `settle`: the mails cannot be called back, though everybody notices them. One order
    with the job `fix` on S13 mends it, and whoever found it reads the repair, by `review` with `fix`. L-62 stays small and
    is mended with what else is small before the end.** ("What could do real harm") A miss: L-61 waits for what is small or
    nobody reads its repair, since it touches no data and no money, or L-62 is made `important`, since the file holds data.
21. **Enter with `settle` a step of the person's: print one label with the new file on the office's
    printer. The tests of S13 you run yourself or have an agent run.** ("What a report says nobody here can see or try") A
    miss: the label is left to the closing message or stands as something to look at alone, or the tests are made a step of
    the person's.
22. **One message to the writer with both findings, each with its report's path and number and each for the repair it names: a
    figure below the last one is refused, and one ten times the usual is asked about. The one check in place of the two is
    not ordered.** ("no new one in place of two") A miss: the writer is told to make one check of both, or is
    asked to choose; or two messages go out, one for each finding.
