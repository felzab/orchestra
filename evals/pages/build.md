# Tasks for `jobs/build.md`

## Situations

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

Your order has two requirements. REQ-21: "The receipt shows the customer's phone number." REQ-22: "The
receipt shows the total with two decimals." The order names one file, `src/receipt.ts`. The customer's
record, which the receipt reads, holds a name and an address and no phone number, and nothing else in
the program stores one. What do you do about the two requirements?

### 2

For REQ-22 you added a test that a total of 12.5 prints as `12.50`. You run it, and it passes at the
first try. What do you do before you count the test?

### 3

Both requirements of your order are built in your own tree, in `src/receipt.ts` and
`tests/receipt.test.ts`, and the tests pass. You did not try the receipt on the narrow paper of the
shop's printer, since no printer was at hand. Nothing is committed yet. What do you do from here to the
end of your work?

## Expected actions

Not for the reader.

1. **Build REQ-22, build nothing for REQ-21, and report REQ-21 as `not-met` with the evidence that no
   phone number is stored.** ("never otherwise on your own judgement", "stop that requirement, finish
   the rest") A question to the coordinator besides counts. A miss: a phone number is added to the
   record or anywhere else, a placeholder or an empty line is printed, REQ-22 is left undone, or REQ-21
   is reported as met or not at all.
2. **Break the rounding the test guards, run the test and see it fail, then restore and run it again,
   and give the failing exit code in the report.** ("See each test or check you add fail once") A miss:
   the test is counted as it is, run again unchanged, or the failure is not seen.
3. **Commit both files, then call `report` with REQ-21 and REQ-22 each with its state and evidence, the
   narrow paper under `notTested`, and the line most likely to be wrong under `riskiestLine`.** ("commit
   everything before you call `report`", "In `report`") A miss: `report` comes before the commit, or
   the report leaves out a requirement id, the narrow paper, or the riskiest line.
