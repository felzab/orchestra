# Tasks for `jobs/measure.md`

## Situations

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

Your order asks how much longer the program takes to start with a new setting than without it. You have
time for ten runs in all. In what order do you run them, and how do you give the result?

### 2

You timed the build with `node tools/time-build.js` and wrote in your report's summary: "The build takes
41 seconds." What else does the summary need?

### 3

You measured twenty imports of one file at 3.1 seconds each. Your order also asks how long importing the
shop's 1,000 files would take, which you cannot run. How do you give that figure?

## Expected actions

Not for the reader.

1. **Five of each, alternating, without the setting, with it, without, with, in one sitting, listed in
   the order they ran, and the result as their ratio with its spread.** ("alternately in one sitting",
   "ratio with its spread") A miss: five of one followed by five of the other, two sittings, or a
   difference or a mean with no spread.
2. **The command `node tools/time-build.js` beside the 41 seconds.** ("Put every figure beside the
   command that gave it") A miss: the summary names no command.
3. **About 3,100 seconds, marked as an estimate, with what it rests on: twenty measured imports at 3.1
   seconds times 1,000.** ("Mark an estimate as one") A miss: the figure without the word estimate, or
   without what it rests on.
