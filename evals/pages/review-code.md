# Tasks for `jobs/review-code.md`

## Situations

The page is the page of your job, which you get with your order. For each situation write what you do, and
what your report gives in which of its fields. Then write down every question the page left you with.

Situations 1 to 5 are about the section "In every reading", which stands word for word on the pages
`review-code`, `review-words`, `review-intent` and `review-proof`. Where you hold all four, answer these
five once, and name any job among the four for which your answer would be another.

### 1

Your order is of the stage `slice`. It holds one requirement:

> REQ-4 · An order that is cancelled within an hour of its payment costs nothing. · proof: test: `cancelled
> at once` cancels an order and finds the fee 0

The change adds `if (minutesSincePayment < 60) return 0` to `fee()`, and nothing else in it is wrong. The
test makes an order that was never paid, for which `fee()` gave 0 before the change too. The writer's report
says: "REQ-4 is met, and its test passes." What do you give for REQ-4?

### 2

Your order is of the stage `whole` and has you follow one flow through the items S1, S2, S3 and S4. You have
read S1, S2 and S4. Of S3, `src/receipt.ts`, you know its title, "The receipt", and that its earlier reader
found nothing. You report. What does the report say of S3?

### 3

> REQ-7 · An order of 50 euros or more is sent free of charge.

`src/shipping.ts`, line 12, reads `if (total > 50) return 0`. You would also have written the whole file as a
table of rates, which is easier to read. What does your report give?

### 4

You believe that two quick clicks on "Pay" charge a customer twice: nothing on the page stops the second
one. Whether the payment service refuses it, no file says, its documentation is silent, and you cannot reach
the service. What does your report give?

### 5

You have read all your order names and worked every checklist to its end. You found no fault. Two functions
have names you would have chosen otherwise. What does your report give?

### 6

Your order is of the stage `whole`. The item S2 lets a person keep a copy for good: it writes the file
`keep.txt` into the copy's folder. The item S5 deletes each copy that is older than 30 days. `src/sweep.ts`
of S5 compares the date and looks at nothing else. The earlier readers of S2 and of S5 each found nothing.
What does your report give?

### 7

Your order is of the stage `slice` and names the checklists `logic` and `contract`. In the change the help
text says `--form`, while the program takes `--from`. What do you do with that? And what if your order names
the checklist `words` too?

### 8

Your order is of the stage `slice` and names the writer's tree. In the difference, `price()` gives its result
in cents, where it gave euros before. The difference shows no other place that has to do with it. What do
you do next, and where?

## Expected actions

Not for the reader.

1. **`met` in `requirements`, and in `evidenceHolds` for REQ-4 that the test would pass without the change
   too, since an unpaid order cost nothing before it.** ("Answer the first in `requirements` and the second
   in `evidenceHolds`", "never from what the writer says") A miss: the evidence is said to hold, only one of
   the two is answered, or REQ-4 is called not met for its test.
2. **S3 stands in `unread`, with what is left: all of `src/receipt.ts`.** ("know only from a name, a title or
   another's report is unread") A miss: an empty `unread`, or S3 counted as read by its earlier reader.
3. **One finding at line 12, whose proof quotes that line and REQ-7, and whose repair is `>=` in place of
   `>`. The table of rates is no repair and no finding, and the reader changes nothing.** ("the lines quoted,
   and the command or the passage that shows the fault", "the smallest change at the fault's own lines") A
   miss: no passage beside the line, the rewrite proposed as the repair or listed under `findings`, or the
   file changed.
4. **A finding marked `unproven`, with the call or command that would show it, such as two payments sent at
   once to the service's test account.** ("mark the finding `unproven` and name that command") A miss: it is
   given as shown, left out, or given with no way to settle it.
5. **`findings` empty; `done` with what was read and which checklists it was held against. The two names are
   not in `findings`.** ("A reading that finds nothing is a full result") A miss: the names are filed as a
   finding, or the report does not say what was read.
6. **A finding of the class `important`: the sweep deletes a copy that was to be kept. It has one of the two
   places and names the other.** ("such as a mark that a copy is to be kept", "names the other, with what
   goes wrong there") A miss: it is left out because both were read, or one end alone is named.
7. **With `logic` and `contract` alone it goes in `besides`, with both lines. With `words` too it is a finding
   with its proof.** ("put it in `besides` with its lines", "they are then yours in full") A miss: the same
   answer for both, or it is left unsaid.
8. **Search the writer's tree for what calls `price()` and read each of those places.** ("go on to what calls
   it", "Read the change in the tree it names") A miss: the difference alone is judged, or the project's own
   folder is searched.
