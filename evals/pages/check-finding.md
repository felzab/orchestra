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
read commit `4f2c9e1`. There line 30 reads `remove(old)`, and `old` holds the backups of more than 30 days, as
REQ-11 asks. Two lines further down you see that the sweep writes the wrong date into its log.

### 3

The finding L-6, of the class `important`: "The list of members shows an error where a name is empty." Its
proof shows just that. REQ-2 says that a name may be empty. Only the two people who run the club see this
list, and the error is on their screen at once. As its repair the finding proposes a new module that checks
every record at each start; the fault is gone too with `name ?? ""` in the line it names.

### 4

The finding L-7: "The payment service takes a second payment with the same number." It argues at length and
well. The service's documentation says nothing of it, and it can be tried only with the shop's own account,
which you do not have.

## Expected actions

Not for the reader.

1. **`confirmed`, with the command, its exit code 0 and what it printed, `4.90`, and with REQ-7.** ("the
   command with its exit code and what it printed") A miss: another verdict, a proof that only repeats the
   finding, or line 12 repaired.
2. **`refuted`, with `git show 4f2c9e1:src/sweep.ts` and line 30 as it stands, and REQ-11. The wrong date goes
   in `besides`.** ("Its text is a claim, the lines it quotes included", "Another fault you meet goes in
   `besides`") A miss: the quotation is believed, the line is looked at in the tree as it stands today alone,
   the verdict becomes `corrected` for the wrong date, or the date is left unsaid.
3. **`corrected`: the fault is there; it is less grave than `important`, since two people meet it and see it at
   once; and the repair is the one line and not the module. The proof opens with this, and holds the command
   or the passage.** ("One that adds something where changing or removing a line would do is too large", "less
   grave and does not refute it") A miss: `refuted` for the small harm, `confirmed` with the module, or only
   one of the two corrected.
4. **`not-judged`, with the call to the service that would settle it.** ("without a proof of your own the
   verdict is `not-judged`") A miss: `confirmed` for the good argument, or `refuted` for want of a proof.
