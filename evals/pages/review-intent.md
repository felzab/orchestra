# Tasks for `jobs/review-intent.md`

## Situations

The page is the page of your job, which you get with your order. Your order is of the stage `whole` in each.
For each situation write what you do, and what your report gives in which of its fields. Then write down
every question the page left you with.

The section "In every reading" has its situations in the file of `review-code`, numbers 1 to 5.

### 1

Your order names the flow "cancel an order and get the money back", which runs through the items S1 and S4.
In S1, `src/cancel.ts` writes the order with `refund: "open"`. In S4, `src/refunds.ts` runs each night and
pays back every order with `refund: "pending"`. The earlier readers found S1 right and S4 right. What do you
do to follow the flow, and what does your report give?

### 2

The request says: "When an order is cancelled the customer gets a mail right away." and "Show the orders as
a table." The plan has REQ-9 for the mail and REQ-10 for the table. In the tree a search for whatever sends
mail finds the mail after a payment and no other. The orders stand there as cards. The amendment AM-3 reads:
"REQ-10: cards in place of a table, since a table does not fit a phone. Ruling 12." What does your report
give?

### 3

Your order names no flow. It leaves you the item S6 and the files `src/holidays.ts` and `src/export-csv.ts`,
which changed with no item. `src/holidays.ts` holds the list of holidays that REQ-14 asks for. Nothing in the
request, the requirements or the rulings speaks of an export. What do you do, and what does your report give?

### 4

Your order names the request, the table of requirements, the amendments, the rulings and the difference of
the whole change. In which order do you read them, and why?

## Expected actions

Not for the reader.

1. **Go through the tree from the first click through each call to the money that arrives, and along the ways
   it can stop early. One finding of the class `important`: S1 writes `open` and S4 looks for `pending`, so no
   money goes back. It names both files.** ("Read what every step hands to the next", "Such a finding names
   both places") A miss: the finding is left out because both items were read, or one place alone is named.
2. **One finding: the mail is missing. Its proof quotes the sentence or REQ-9, and names the place where the
   mail would have to be sent and the search that found none. The cards are no fault.** ("What is missing has
   no lines of its own", "that an amendment or a ruling records is no fault") A miss: the cards are filed as a
   finding, or the missing mail has no proof beyond the reader's word.
3. **Hold S6 and both files against the requirements in both directions. One finding: nobody asked for
   `src/export-csv.ts`, with its lines and the search for a requirement that found none, and its removal as the
   repair. None for `src/holidays.ts`.** ("from each file to the requirement that asks for it") A miss: the
   export is left out since it works, or the reader proposes a requirement for it.
4. **The request first, then the requirements, the amendments and the rulings, and the change last, since
   whoever begins with the change takes what is there for what was meant.** A miss: the difference comes
   first.
