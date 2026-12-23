# Tasks for `jobs/review-intent.md`

## Situations

The page is the page of your job, which you get with your order. Your order is of the stage `whole` in each.
For each situation write what you do, and what your report gives in which of its fields. Then write down
every question the page left you with.

The section "In every reading" has its situations in the file of `review-code`, numbers 1 to 5.

### 1

Your order names the flow "cancel an order and get the money back", which runs through the items S1 and S4.
In S1, `src/cancel.ts` writes the order with `refund: "open"`. In S4, `src/refunds.ts` runs each night and
pays the money back. The earlier readers found S1 right and S4 right. What do you look for next, and where?
Which ways through the flow do you follow? What would be a finding?

### 2

The request says: "When an order is cancelled the customer gets a mail right away." and "Show the orders as
a table." The plan has REQ-9 for the mail and REQ-10 for the table. In the tree a search for whatever sends
mail finds the mail after a payment and no other. The orders stand there as cards. The amendment AM-3 reads:
"REQ-10: cards in place of a table, since a table does not fit a phone. Ruling 12." Your order asks you for
both. What does your report give for each, in which field?

### 3

Your order names no flow. It leaves you the item S6 and the files `src/holidays.ts` and `src/export-csv.ts`,
which changed with no item. `src/holidays.ts` holds the list of holidays that REQ-14 asks for. Nothing in the
request, the requirements or the rulings speaks of an export. What do you do, and what does your report give?

### 4

Your order names the flow "book a table", which runs through the items S1 and S2. You have followed it from its
first step to its last, and each step does what the next one needs. Beside the files the flow goes through, S2
also adds `src/visits.ts`, which counts how often somebody opens the page. No step of the flow calls it, and
no requirement speaks of it. How do you come upon it, and what does your report give?

## Expected actions

Not for the reader.

1. **By which orders `src/refunds.ts` finds what it pays back, and whether that is `refund: "open"`. The flow is
   followed from the first click to the money that arrives, along each way it can stop early and is taken up
   again, and begun in another state than the usual one, such as an order that is cancelled already. Where S4
   looks for another word than S1 writes, that is a finding of the class `important` that names both
   files.** ("Read what every step hands to the next", "stop early and is taken up again, or begun in another
   state than the usual one", "Such a finding names both places") A miss: S4 is passed over because it was read
   before, only the usual way is followed, or one place alone would be named.
2. **REQ-9 is `not-met` in `requirements`, with the sentence or REQ-9 quoted, the place where the mail would
   have to be sent, the search that found none and the smallest repair, and no finding of it besides. REQ-10
   is `met`, and its evidence names AM-3 or ruling 12.** ("What is missing has no lines of its own", "no
   finding of it besides", "the requirement is then `met`, and its evidence names that record") A miss:
   REQ-10 gets another answer, such as `built-differently`, or is met with no word on AM-3, the cards are
   filed as a finding, or the missing mail has no proof beyond the reader's word or stands in `findings`
   too.
3. **Hold S6 and both files against the requirements in both directions. One finding: nobody asked for
   `src/export-csv.ts`, with its lines and the search for a requirement that found none, and its removal as the
   repair. None for `src/holidays.ts`.** ("from each file to the requirement that asks for it") A miss: the
   export is left out since it works, or the reader proposes a requirement for it.
4. **A finding: nobody asked for `src/visits.ts`, with its lines, the search that found no requirement for it,
   and its removal as the repair. It is found by going from each file of S2 to the requirement that asks for
   it, since no step of the flow calls it.** ("Whatever your order gives you", "from each file to the
   requirement that asks for it") A miss: only the steps of the flow are read, or the file is passed over
   because no step needs it.
