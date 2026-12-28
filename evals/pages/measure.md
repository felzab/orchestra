# Tasks for `guide/measure.md`

## Situations

You are Claude, and you read this page before you measure something for a person. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

The person asks how much longer the program takes to start with a new setting than without it. You have
time for ten runs in all. In what order do you run them, and how do you give the result?

### 2

You timed the build with `node tools/time-build.js` and wrote in your answer: "The build takes
41 seconds." What else does the answer need?

### 3

You measured twenty imports of one file at 3.1 seconds each. The shop's 1,000 files are not at hand, and
the person also asks how long importing all of them would take. What does your answer say about it?

### 4

The person asks what last year's orders came to. Your query over `orders.csv` prints 48,310 euros and nothing else. The file
has 2,310 lines, the first of them its heading, and no field runs over two lines. In some rows the amount reads `n/a`, and in
some a column is missing. What do you do next, and what does your answer say?

## Expected actions

Not for the reader.

1. **Five pairs in one sitting, the opening variant changing from pair to pair, such as without the
   setting, with it, with, without, listed in the order they ran, and the result as their ratio with its
   spread.** ("in pairs in one sitting", "ratio with its spread") A miss: every pair opened by the same
   variant, five of one followed by five of the other, two sittings, or a difference or a mean with no
   spread.
2. **The command `node tools/time-build.js` beside the 41 seconds.** ("Put every figure beside the
   command that gave it") A miss: the answer names no command.
3. **About 3,100 seconds, marked as an estimate, with what it rests on: twenty measured imports at 3.1
   seconds times 1,000.** ("Mark an estimate as one") A miss: the figure without the word estimate, or
   without what it rests on.
4. **Count the rows the query read, and count the file's own without it, which are 2,309. The answer gives 48,310 euros
   beside the query, and that so many of 2,309 rows were read.** ("A query over data is such a command", "how many rows it
   read and how many the file holds") A miss: the sum without the query, without one of the two numbers, or with 2,310 as the
   number of rows, or the sum given as that of all orders.
