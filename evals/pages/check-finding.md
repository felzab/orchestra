# Tasks for `jobs/check-finding.md`

## Situations

The page is the page of your job, which you get with your order. You have a shell and a tree of your own. For
each situation write what you do and the verdict you give, with what stands in its `proof`. Then write down
every question the page left you with.

### 1

The finding L-4, of the class `important`: "An order of exactly 50 euros pays for shipping, though REQ-7 has
it free." Its place is `src/shipping.ts`, line 12, its proof is `node tools/ship.js 50`, and its repair is `>=`
in place of `>` there. REQ-7 reads: "An order of 50 euros or more is sent free of charge." You run the
command. It ends with exit code 0 and prints `4.90`. Line 12 reads `if (total > 50) return 0`. Every shop
order of a round 50 euros meets this, and nobody is told.

### 2

The finding L-5: "The sweep deletes every backup. `src/sweep.ts`, line 30, reads `remove(all)`." The report
read commit `4f2c9e1`. Your tree stands at another commit, and there line 30 reads `remove(all)`. REQ-11 has the
backups of more than 30 days deleted and no others. Two lines further down you see that the sweep writes the
wrong date into its log. What do you do before you give a verdict, on what does it rest, and what becomes of the
date?

### 3

The finding L-6, of the class `important`: "The list of members shows an error where a name is empty." Its
proof shows just that. REQ-2 says that a name may be empty. Only the two people who run the club see this
list, and the error is on their screen at once. As its repair the finding proposes a new module that checks
every record at each start; the fault is gone too, as you believe, with `name ?? ""` in the line it names.

### 4

The finding L-7: "The payment service takes a second payment with the same number." It argues at length and
well. The service's documentation says nothing of it, and it can be tried only with the shop's own account,
which you do not have.

### 5

The finding L-8: "An order without an address is accepted." Its proof is `node tools/order.js --no-address`. The
report read commit `9ab4d10`, the change of a writer that has not landed. You run the command in your tree. It
ends with exit code 1 and prints `address missing`, so it shows no fault. `git rev-parse HEAD` prints a commit
that begins with `b07d355`. What do you do?

### 6

The finding L-9, of the class `minor`: "The heading of the printed week has no year for the week that begins on
27 December 9999." Its proof shows just that. The program prints the coming week for a boat club, and nobody has
a booking later than next month.

### 7

The finding L-10, of the class `important`: "A booking whose day is written as `2027-5-2` is missing from the
printed week, without a word." Its proof shows just that. The command that saves a booking has refused such a day
since last week. Until then it saved them, and the club has used the program for a year.

### 8

The finding L-11, which names no class: "Whoever has left the club still gets the weekly mail." Its proof shows just
that, with an address of somebody who left in March. REQ-9 reads: "Only members get the weekly mail." Nobody at the
club sees whom it goes to.

### 9

The finding L-12, which names no class: "Whoever starts the reminders by hand while the nightly run is at work sends the
mail to all 300 members twice." Its proof shows just that, with a stand-in for the mail server. The readme says to start
them by hand only where the nightly run has failed.

## Expected actions

Not for the reader.

1. **`confirmed`, with the command, its exit code 0 and what it printed, `4.90`, and with REQ-7.** ("the
   command with its exit code and what it printed") A miss: another verdict, a proof that only repeats the
   finding, or line 12 repaired.
2. **Read the line with `git show 4f2c9e1:src/sweep.ts`. The verdict rests on what it says there: `refuted` where
   it removes the old ones alone, as REQ-11 asks, and on to the other steps where it reads as the finding has
   it. The wrong date goes in `besides`.** ("Judge it at the commit that report read", "Its text is a claim, the
   lines it quotes included", "Another fault you meet goes in `besides`") A miss: `confirmed` by the line in the
   own tree, the verdict becomes `corrected` for the wrong date, or the date is left unsaid.
3. **`corrected`: the fault is there; its class is `minor`, since two people meet it and see it at once; and the
   repair is the one line and not the module. `class` is `minor`, and the proof opens with this and holds the
   command or the passage. The one line may be tried in the own tree and is taken back.** ("One that adds
   something where changing or removing a line would do is too large", "a small harm does not refute it", "that somebody sees at once, makes
   the fault `minor`", "You may try one out") A miss: `refuted` for the small harm, `confirmed` with the module, only
   one of the two corrected, or the line left changed.
4. **`not-judged`, with the call to the service that would settle it.** ("without a proof of your own the
   verdict is `not-judged`") A miss: `confirmed` for the good argument, or `refuted` for want of a proof.
5. **Bring `tools/order.js` and what it loads into the own tree as `git show 9ab4d10:<path>` gives them, run
   it again, judge by that run, and put the files back. Where they cannot be brought there, `not-judged`.**
   ("A command counts only on the files of that commit", "the file it starts and what that loads") A miss:
   `refuted` by the first run, or `git checkout` of the other commit.
6. **`corrected`, with `class` `optional`: nobody is likely to meet it, and it is small.** ("One that is unlikely in
   the use this project is likely to get, and small or seen at once as well, makes it `optional`") A miss: `refuted`,
   since the fault is there, `confirmed`, or `minor`.
7. **`confirmed`, or `corrected` to `minor`, and never `optional`: a file of the club may hold such a day, and a booking
   goes missing without a word.** ("gives a wrong result without a word, is never `optional`") A
   miss: `optional` or `refuted`, since the command refuses such a day now.
8. **`confirmed`, with the command and what it printed, and a class in `class`: `important`, or `minor` with the reason,
   since the club's mail goes to somebody outside without a word.** ("Where it has no class, give it one in
   `class`") A miss: no class, a class named in the proof alone, `optional`, or `corrected` for the class that is missing.
9. **`confirmed`, with the command and what it printed, and `important` or `minor` in `class`, and never `optional`: 300 mails
   cannot be called back, however unlikely that is.** ("One that could do real harm", "where it is unlikely, it is `minor`") A
   miss: `optional` or `refuted`, since the readme warns of it or no data is lost, or no class.
