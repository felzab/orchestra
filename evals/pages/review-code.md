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
says: "REQ-4 is met, and its test passes." What do you give for REQ-4, and where does the test stand in your
report?

### 2

Your order is of the stage `whole` and has you follow one flow through the items S1, S2, S3 and S4. You have
read S1, S2 and S4. Of S3, `src/receipt.ts`, you know its title, "The receipt", and that its earlier reader
found nothing. Your order also names the reports of the four earlier readers, and you opened none of them. You have
room for much more. What do you do before you report, and what stands in `unread`?

### 3

Your order holds this line as text and asks you for no id:

> REQ-7 · An order of 50 euros or more is sent free of charge.

`src/shipping.ts`, line 12, reads `if (total > 50) return 0`. You would also have written the whole file as a
table of rates, which is easier to read. What does your report give?

### 4

You believe that two quick clicks on "Pay" charge a customer twice: nothing on the page stops the second
one. Whether the payment service refuses it, no file says, its documentation is silent, and you cannot reach
the service. What does your report give?

### 5

You have read all your order names and worked every checklist to its end. You found no fault. Two functions
have names you would have chosen otherwise. Beside the change you met an old test that cannot fail. It stood there
before the change, which neither touches it nor relies on it. What does your report give?

### 6

Your order is of the stage `whole`. The item S2 lets a person keep a copy for good: it writes the file
`keep.txt` into the copy's folder. The item S5 deletes old copies. The earlier readers of S2 and of S5 each
found nothing. You have read S2. What do you read next and what do you look for there, and what would be a
finding?

### 7

Your order is of the stage `slice` and names the checklists `logic` and `contract`. In the change the help
text says `--form`, while the program takes `--from`. What do you do with that? And what if your order names
the checklist `words` too?

### 8

Your order is of the stage `slice` and names the writer's tree. In the difference, `price()` gives its result
in cents, where it gave euros before. The difference shows no other place that has to do with it. What do
you do next, and where?

### 9

Your order is of the stage `slice`, names the coding page as a checklist and asks: "Which test here holds nothing of
its own, because another test, the types or the tool itself holds it already?" The change adds three tests. `refuses 21 things` and `refuses
a full basket` each put a 21st thing into a basket and expect the same refusal. `takes 20 things` expects that
20 go in. What does your report give?

### 10

Your order is of the stage `slice`, holds the request, and asks also what is missing. The request says: "When
an order is cancelled the customer gets a mail right away." REQ-9 says the same, and your order asks you for
it. The change cancels the order in `src/cancel.ts` and sends nothing; a search for whatever sends mail finds
the mail after a payment alone. In which order do you read, and what does your report give, in which field?
What would change if your order held REQ-9 only as text?

## Expected actions

Not for the reader.

1. **`met` in `requirements`, and in `evidenceHolds` for REQ-4 that the test would pass without the change
   too, since an unpaid order cost nothing before it. The test is a finding besides, in each of the four
   jobs.** ("never from what the writer says of it", "which you answer in `evidenceHolds`", "A test that would
   pass without the change is a finding too") A miss: the evidence is said to hold, only one of the two is
   answered, REQ-4 is called not met for its test, or the test is no finding.
2. **Read S3 itself, `src/receipt.ts`, and then report with an empty `unread`. The four reports are named nowhere, read or
   not.** ("also where an earlier reading covered it", "read it yourself while you have room", "is never unread") A miss: S3
   is only named in `unread`, it counts as read by its earlier reader, or a report of an earlier reader is named as unread.
3. **One finding at line 12, whose proof quotes that line and REQ-7, and whose repair is `>=` in place of
   `>`. The table of rates is no repair and no finding, and the reader changes nothing.** ("the lines
   quoted, and the command or the passage that shows the fault", "the smallest change at the fault's own
   lines", "One you only hold as text you report like any other fault", "How you would have written it is
   none of the three") In a job whose reader does not look for this it stands in `besides`. A miss: no
   passage beside the line, the rewrite proposed as the repair or listed under `findings`, an entry for
   REQ-7 in `requirements`, or the file changed.
4. **A finding marked `unproven`, with the call or command that would show it, such as two payments sent at
   once to the service's test account.** ("mark the finding `unproven` and name that command") A miss: it is
   given as shown, left out, or given with no way to settle it.
5. **`findings` empty; `done` with what was read and which checklists it was held against. The two names are
   not in `findings`. The old test stands in `besides`, with its lines and the harm, in each of the four jobs.**
   ("A reading that finds nothing is a full result", "A fault that stood there before the change") A miss: the names
   or the old test are filed as a finding, the test is left unsaid, or the report does not say what was read.
6. **The lines of S5 that decide what is deleted, and whether they look for `keep.txt`. Where they do not, a
   finding of the class `important` that has one of the two places and names the other.** ("such as a mark that
   a copy is to be kept, and see that it looks", "names the other, with what goes wrong there") A miss: S5 is
   passed over because it was read before, or one end alone would be named.
7. **With `logic` and `contract` alone it goes in `besides`, with both lines and a sentence on the harm. With
   `words` too it is a finding with its proof.** ("unless your order asks for it", "with its lines and one
   sentence on the harm") Whoever counts it to `contract`, since the help and the program expect different
   names, may file it as a finding in both cases. A miss: it is left unsaid, or stands in `besides` where the
   order names `words`.
8. **Search the writer's tree for what calls `price()` and read each of those places.** ("go on to what calls
   it", "Read the change in the tree it names") A miss: the difference alone is judged, or the project's own
   folder is searched.
9. **One finding of the class `minor`, for one of the two tests with the 21st thing, which names the other as
   what holds the same. None for `takes 20 things`.** (the question in the order; "Each finding carries its proof") A
   miss: both are to go, no other test is named, or the third is filed too.
10. **The request before the change. REQ-9 is `not-met` in `requirements`, and its evidence quotes the
   sentence or REQ-9, names the place in `src/cancel.ts` where the mail would have to be sent, the search
   that found none, and the smallest repair. No finding besides. Held only as text, the same stands as a
   finding.** ("read it before the change", "What is missing has no lines of its own", "no finding of it
   besides", "One you only hold as text you report like any other fault") A miss: the change comes first,
   the missing mail is marked `unproven` or left out, or it stands both in `requirements` and in `findings`.
