# Tasks for `jobs/review-proof.md`

## Situations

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
