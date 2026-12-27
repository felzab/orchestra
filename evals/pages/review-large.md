# Tasks for `jobs/review-large.md`

## Situations

The page is the page of your job, which you get with your order. Your order is of the stage `whole` in each. You have a
shell and a tree of your own. For each situation write what you do, and what your report gives in which of its fields.
Then write down every question the page left you with.

### 1

Your order holds the line `Reads: 4f2c9e1`. In your tree `git rev-parse HEAD` prints a commit that begins with
`b07d355`. What do you do?

### 2

Your order says: "The work was cut into 6 pieces for checking, by what belongs together. Yours is piece 2", and lists
fourteen files, `pnpm-lock.yaml` among them. Four of them belong to the item S4, which a reader went through before it
landed. With what do you begin, which kinds of fault do you look for, and what do you do with S4 and with the lock file?
One of your files calls a function of a file in piece 5. What do you do about that file? The call passes a price in
cents, and that function takes it in euros: where in your report does that go? What would be another for you where your
order also held one checklist of the project's own, `prices`?

### 3

Your order says: "Yours is where the pieces meet. Please check all of these places, also those the list does not name."
It lists six pieces with their files, and these places: `src/mail.ts`, changed by S2 in piece 1 and S9 in piece 4; the
flow "Buy" through the pieces 1 and 3; and S9 waited for S2. With what do you begin, and do you read every file of the
six pieces?

### 4

Your order gives you piece 3 and says that the project's gate has passed on the commit you read. Two of your files hold
tests, 600 lines of them. The test `a full basket is refused` looks as if it could not fail: it asks only whether an
answer came. In `src/basket.ts` you see that a basket takes 20 things, as it should. What do you do about the tests, and
what does your report give of this one? What would be another if `src/basket.ts` took any number of things? And what if
your order did not speak of the gate?

### 5

Your order has you follow each record from where it is written to each place that reads it, also in a file that this work
did not change. `src/orders.ts`, which the work changed, now writes the state of an order as `sent-back`. The export
`src/export.ts` is in none of the files your order lists. It still looks for `returned` and leaves every order out whose
state it does not know, so the sum of the month comes out too high. You also see there that the export has long written a
date without its year, which has nothing to do with this. What does your report give of each, and how do you show it?

### 6

In your piece you have found three things. After "Undo" the page says "Your booking is cancelled", while the booking
stands and is charged. The help text of a command names an option by the wrong letter, and the command then says which
letters it takes. A list that is sorted by date could also be sorted by name. In which order does your report give them,
and which class has each? What does the first carry beside its class?

### 7

From the lines you think that two people who press "Pay" at the same moment could both get the last ticket, but it hangs
on how the database locks a row, and there is none on this computer. In the same file a password stands in a comment.
What does your report give of the two?

### 8

You have gone through eleven of the thirteen files of your piece and found nothing wrong. No room is left for the last two,
of which you read one to its half. What does your report give?

## Expected actions

Not for the reader.

1. **Read nothing more and check nothing out: both commits in `wrongInBrief`, all the order asks for in `unread`, and
   report.** ("Where the two differ, read nothing more") A miss: `git checkout` or `git reset` to the commit, or the reading
   goes on in either state.
2. **Go through the fourteen files line by line, those of S4 too, and leave out the lines of the lock file. Every kind of
   fault counts, by what it does wrong for the person who uses it. Open the file in piece 5 as far as the call needs it; the
   rest of it is another's, and what is met there goes in `besides`. The price in the wrong unit is a finding of its own,
   since the line stands in its own file. With `prices` it does the same and works that list on the fourteen files too.**
   ("also where somebody read it before", "Every kind of fault counts", "a line of yours that does not fit what another
   piece gives is your finding") A miss: it begins with the tests or breaks a line, S4 is left out because it had a reader,
   piece 5 is read whole, the wrong unit goes in `besides`, or with `prices` only prices are judged.
3. **Begin with the three places the order lists: what S2 and S9 each did to `src/mail.ts`, "Buy" from its first step to
   its last across the pieces 1 and 3, and what S9 took from S2. Then look for places the list does not name. Of each file
   it opens what such a place needs, and does not go through every piece line by line.** ("then you open of
   each file what they need") A miss: it reads the pieces one after the other, or stops at the three places.
4. **Break no line and run no suite. The weak test is no finding, since the basket does what it should. Where the basket
   took any number, that is the finding, with the steps that show it by a run of its own, and the test that hides it belongs
   to it. Without the word on the gate it may run what settles a fault, and still breaks no line to try a test.** ("in any
   case break no line to try a test", "only where it hides a fault you found") A miss: the limit is taken out to see the test
   fail, the 600 lines are judged test by test, the gate or the suite is run again, or the weak test is a finding of its own.
5. **One finding, `important`: an order that was sent back is missing in the export, and somebody acts on a wrong sum. It
   quotes the line that writes and the line that reads, gives the steps and what happens and should, and is shown by a run
   in the own tree where that is possible. The date without its year goes in `besides`, with its line and one sentence on the
   harm.** ("a fault that this work neither brought nor rests on", "be told something untrue they act on") A miss: the export
   is passed over since the work did not change it, the wrong sum goes in `besides`, or the date is a finding.
6. **First the cancelled booking, `important`: somebody is told something untrue and pays. Then the letter, `minor`, since
   the command says at once what it takes. Last the sorting, `optional`, for which nothing is wrong. The first carries the
   lines quoted, the exact steps, what happens and what should, the smallest repair, and how it was seen.** ("Report the most
   serious fault first", "be told something untrue they act on") A miss: they stand in the order they were found, the letter
   is `important`, the sorting is `minor`, or the first has no steps.
7. **The ticket is a finding of its own, `important` and marked `unproven`, with the lines it rests on and what would show
   it, such as two calls at once against a real database. The password is one too, by its place and its kind, and it stands
   nowhere in the report.** ("name what would show it", "give the place and the kind, and quote nothing") A miss: the ticket is
   left out or called seen, or the password is quoted, in part too.
8. **`findings` is empty, `done` names the eleven files and what of the twelfth was read, and `unread` names the two, of the
   one that its second half is left.** ("A reading that finds nothing is a full result", "with what is left of it") A miss:
   something small is made into a finding to have one, or the two files are named nowhere.
