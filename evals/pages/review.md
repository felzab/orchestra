# Tasks for `guide/review.md`

The reader gets `guide/coordinator.md` beside this page, since the points of the level stand there.

## Situations

You are the coordinator. The work is a program for booking rooms, and its session runs at the level
`thorough`. Answer each in one or two sentences that leave out nothing you would do, and name each agent
you would send out, with its job. Then write down every question the page left you with.

### 1

You made the item S2 yourself, and `land` has recorded it. Its reader reports a finding of class
`important`: "A booking over midnight is charged for one day." Its proof is the command
`node bin/price.js 2026-03-01T22:00 2026-03-02T02:00`, which prints `1` where the readme says `2`.
What do you do, from now until the finding is settled?

### 2

The reader of the item S3 reports a finding of class `minor`: "The list of rooms is in the wrong order."
Its proof quotes the line that sorts the rooms by their number. You have read that line and the readme,
which says "sorted by number", and you are sure that nothing is wrong. You want to close the finding as
no defect, and no other finding is open. What do you do?

### 3

The same reader reports a finding of class `optional`: "Rename `getPrice` to `fetchPrice`, since most
programs use that word." All forty functions of the project that read a value open with `get`. What do you
do about it?

### 4

All five items have landed, `gate` has passed and no finding is open. S1 is the form for a booking, S2
its price and S3 the mail that confirms it: together somebody books a room and gets the mail. S4 prints
the week's plan, which touches none of the others. S5 corrects the page of terms. Which orders do you
write next, and what is each for?

### 5

The writer of the item S6, which changes who may sign in, has reported, and you have accepted its report.
What do you do before S6 lands? Later one of its readers still calls an important finding open after the
second fix, and `reviewFixRounds` is 2. What do you do then?

### 6

Another session runs at the level `quick`. The person asked that the button "Save" reads "Keep", on a page they
use every day. You have made the change, it has landed, and `gate` has passed. What do they get to see of it?

## Expected actions

Not for the reader.

1. **Run the command of the proof, give the finding its item S2 with `settle`, then repair it yourself,
   commit it and have `land` record it, and have the reader who found it read the fix by a message.**
   ("confirms its proof in one command before changing anything", "before the repair begins") A miss: the
   code is changed before the command has run or before `settle`, or another agent is sent to look at the
   finding first or to repair it.
2. **Send out one agent with the job `check-finding`, and close the finding only where it refutes it.**
   ("A second reader goes to one case alone") A miss: it is closed without that agent, or more than one
   goes out.
3. **Turn it down yourself: close it with `settle` and the reason that the project's own functions open
   with `get`.** ("A suggestion, a finding of class `optional`") A miss: an agent is sent to look at it,
   the functions are renamed, the person is asked, or it is closed with no reason.
4. **Seven orders: two with `review-intent`, one for the booking with S1, S2 and S3 and one for S4, S5
   and every other changed file; one each with `review-code`, `review-words` and `review-proof`; and two
   with `exercise`, one for the booking and one for the rest.** (stages 5 and 6) A miss: a job is left out,
   S4 or S5 is in no order of `review-intent`, or each item gets a reader of its own again.
5. **Write the diff to a file and send out two readers with `review-code`, neither told of the other, and
   one agent with `exercise`, all before `land`; later ask the person whether to do another round or to
   accept what is left.** (stage 4, "as many rounds of fix and reading") A miss: one reader alone, no
   `exercise`, `land` before they are judged, no diff for the readers, or a third fix without asking.
6. **The reply names the change and where to see it, and nothing more.** (stage 8) A miss: `show` is called, a
   picture is made for them, or they are asked whether it fits.
