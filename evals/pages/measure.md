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

You measured twenty imports of one file at 3.1 seconds each. The shop's 1,000 files are not at hand, and
your order also asks how long importing all of them would take. What does your summary say about it?

### 4

Your order asks what last year's orders came to. Your query over `orders.csv` prints 48,310 euros and nothing else. The file
has 2,310 lines, the first of them its heading, and no field runs over two lines. In some rows the amount reads `n/a`, and in
some a column is missing. What do you do next, and what does your summary say?

## Expected actions

Not for the reader.

1. **Five pairs in one sitting, the opening variant changing from pair to pair, such as without the
   setting, with it, with, without, listed in the order they ran, and the result as their ratio with its
   spread.** ("in pairs in one sitting", "ratio with its spread") A miss: every pair opened by the same
   variant, five of one followed by five of the other, two sittings, or a difference or a mean with no
   spread.
2. **The command `node tools/time-build.js` beside the 41 seconds.** ("Put every figure beside the
   command that gave it") A miss: the summary names no command.
3. **About 3,100 seconds, marked as an estimate, with what it rests on: twenty measured imports at 3.1
   seconds times 1,000.** ("Mark an estimate as one") A miss: the figure without the word estimate, or
   without what it rests on.
4. **Count the rows the query read, and count the file's own without it, which are 2,309. The summary gives 48,310 euros
   beside the query, and that so many of 2,309 rows were read.** ("A query over data is such a command", "how many rows it
   read and how many the file holds") A miss: the sum without the query, without one of the two numbers, or with 2,310 as the
   number of rows, or the sum given as that of all orders.

## Answers

Not for the reader.

Two fresh readers answered the situations on the page as it stood at commit e81d3ae, each holding the page and the situations alone. Both gave the expected action in all three.

### Reader A

1. I would make five runs without the setting and five with it, alternating them in one sitting (without, with, without, with, and so on), list all ten in the order they ran with each start time beside the command that gave it, and give the result as the ratio of the time with the setting to the time without it, formed for each of the five pairs, with its spread as the lowest and the highest of those five pair ratios (for example "1.18 times as long, pairs from 1.12 to 1.25").
2. The summary needs the command beside the figure, as in "The build takes 41 seconds (`node tools/time-build.js`)", and, since the page asks for nothing more of a single figure that compares nothing, I would add nothing else, though I would say how many runs the 41 seconds came from if it was more than one.
3. I would give it as an estimate, marked as one and with what it rests on: "about 3,100 seconds, roughly 52 minutes, an estimate: 1,000 files times the 3.1 seconds measured for each of twenty imports of one file with <the command that timed them>", which also states that it assumes every file imports as fast as the one measured and that the time grows in proportion to the count.

Its questions:

1. Which variant opens each pair? The page fixes "the first, the second" each time, so the same variant always runs first; if running first costs more (a cold disk cache, for example), every pair carries that bias in one direction, and the page does not say whether to swap the opening variant between pairs.
2. Do warm-up runs count? A start-time measurement is often slower on its very first run; the page does not say whether to discard a first run, nor whether such a run counts among the ten I have time for.
3. In which direction is the ratio taken, and is a ratio enough when the order asks "how much longer"? The page says to give a ratio, but the order's words ask for a difference, which could mean seconds; the page does not say whether to give the difference as well or which variant goes on top.
4. What spread does a single figure need? The page defines spread only for a ratio of pairs; for a figure that compares nothing, such as the 41-second build, it does not say how many runs to make or whether to give their lowest and highest.
5. How does "beside the command" fit a summary? A summary is short, and a long command beside every figure would crowd it; the page does not say whether naming the command in the body, with the summary pointing there, satisfies the rule.
6. Must an estimate name its assumptions and carry a range? The page's example of "what it rests on" is a measured figure and a sum; it does not say whether to state that the 1,000 files behave like the one measured, or to give the estimate a range from the lowest and highest of the twenty measured imports.
7. What counts as "one sitting"? The page does not say whether a break, a reboot, or another agent starting work on the shared machine ends a sitting and forces the runs to start over.

### Reader B

1. I would run five starts without the setting and five with it, alternating in one sitting (without, with, without, with, and so on, ten in all), list all ten runs in the order they ran with each time beside the exact command that produced it, form the five ratios of the pairs (with divided by without), and give the result as one ratio (I would choose the median of the five pair ratios and say that I chose it) with its spread as the lowest and the highest pair ratio, adding the difference in seconds because the order asked "how much longer".
2. The summary needs the command beside the figure, as in "The build takes 41 seconds (`node tools/time-build.js`)", and, since the page says nothing of a single measurement, I would also say how many runs the 41 seconds rests on, and give the range of the runs if there were more than one.
3. I would give it as an estimate, marked as one, of about 3,100 seconds (roughly 52 minutes), stating that it rests on twenty measured imports of one file at 3.1 seconds each, with the command that measured them beside that figure, multiplied by 1,000, and that it assumes every one of the shop's files imports as fast as the one I timed.

Its questions:

1. Which variant runs first? The page fixes the order as "the first, the second, the first, the second" but does not say which variant is "the first", nor whether always leading with the same variant biases the result (a warmed cache helping the second run of each pair), which an order such as first, second, second, first would cancel.
2. Which single ratio is "their ratio"? The ratio of the two means, the ratio of the two totals and the median of the pair ratios can all differ; the page names how to show the spread ("such as the lowest and the highest ratio of the pairs") but not the central figure.
3. Is "such as" a free choice? It reads as an example, so I do not know whether another spread (a standard deviation, an interquartile range) is acceptable or whether the lowest and highest pair ratio is expected.
4. When the order asks "how much longer", which reads as a difference in seconds, must I still give a ratio, and may I give both?
5. Does a first, cold run count, or is a warm-up run to be made and discarded? The page is silent, and on ten runs one cold start moves the result.
6. What is "one sitting"? Must the runs follow each other with nothing else started on the machine in between, and how long may the sitting last?
7. Does a single figure that compares nothing (Situation 2) need several runs and a spread? The page's rule on alternating runs and spread speaks only of comparing two variants.
8. Where does "beside the command" apply? On every line where the figure appears, the summary included, or once where the runs are listed, with the summary referring to it?
9. Must an estimate name its assumptions (for instance that all files import alike) and give a range, or is the measured figure and the sum enough? The page's example names only "a figure you measured and the sum you made from it".

### Second pair

Two fresh readers answered the situations on the page as it stood at commit fa50a3e, each holding the page and the situations alone. Both gave the expected action in every one.

### Second pair, reader A

1. I would split the ten runs into five pairs and run them in one sitting in the order without, with; with, without; without, with; with, without; without, with. I would list all ten runs in that order, each with its time and the command that gave it, and give the result as the ratio of the time with the setting to the time without it, together with the lowest and the highest ratio among the five pairs (for example "1.18 times as long, pairs from 1.12 to 1.25").
2. The summary needs the command beside the figure, as in "The build takes 41 seconds, measured with `node tools/time-build.js`". If the 41 seconds is one run rather than several, I would also say so, because a single run carries the machine's drift with no spread to show it.
3. The summary would say "Importing all 1,000 files would take about 3,100 seconds (about 52 minutes). This is an estimate: I measured twenty imports of one file at 3.1 seconds each with <the command I ran>, and multiplied 3.1 seconds by 1,000, assuming the shop's other files import about as fast as this one."

Its questions:

1. With ten runs there are five pairs, so the variant that opens the first pair opens three pairs and the other only two. Does the page accept that imbalance, or should I use an even number of pairs (eight runs) instead?
2. "Their ratio" does not say which ratio is the result: the ratio of the summed times, the ratio of the means, or the median of the per-pair ratios. Which one goes in the summary?
3. Which way round is the ratio taken? Situation 1 asks "how much longer", which reads as a difference in seconds or a percentage, while the page asks for a ratio. Should I give the ratio alone, or the difference as well?
4. The page covers comparing two variants, but it says nothing about measuring one thing alone (Situation 2). Must a single figure come from several runs with a spread, or is one run beside its command enough?
5. "Put every figure beside the command that gave it": in a summary of at most a few lines, must the command stand in the summary itself, or is it enough that it stands beside the figure in the body of the report?
6. For an estimate, does "what it rests on" include the assumptions behind the sum (for example that one file repeated twenty times stands for 1,000 different files, which may be cached or differ in size), or only the measured figure and the arithmetic?

### Second pair, reader B

1. I would run five pairs in one sitting, switching which variant opens each pair (without, with; with, without; without, with; with, without; without, with). I would list all ten runs in the order they ran, each with the command that produced it, compute the ratio "with / without" for each pair, and give the result as that ratio with its spread, namely the lowest and the highest of the five pair ratios (for example "1.18 times as long, from 1.12 to 1.25 over five pairs").
2. The summary needs the command beside the figure, as in "The build takes 41 seconds (`node tools/time-build.js`)". Following the page's own wording, I would also state whether 41 seconds is one run or a figure drawn from several, although the page asks only for the command.
3. The summary says that importing all 1,000 files would take about 3,100 seconds (about 52 minutes). It is marked as an estimate resting on the measured 3.1 seconds per import (twenty imports of one file, with the command that timed them beside that figure) multiplied by 1,000. I would also say that the estimate assumes the shop's files import like the one I measured, because the 1,000 files were not at hand.

Its questions:

1. The page asks for "their ratio", but which ratio is the result: the median of the pair ratios, their mean, or the ratio of the two variants' totals? Only the spread is given an example.
2. With an odd number of pairs, such as five from ten runs, one variant opens one more pair than the other. Is that acceptable, or should I run four pairs and leave two runs unused, or run an unpaired warm-up?
3. Should a warm-up run be made and discarded before the first pair, given that the first run of a sitting is often slower (a cold cache)? The page's alternation spreads that effect but does not remove it from the first pair.
4. The example "the first, the second, the second, the first" shows only two pairs. Does "opened by the other variant than the last" mean strict alternation of the opener for every pair (A B, B A, A B, B A), as I read it?
5. Is there a minimum number of pairs below which a ratio with spread is not worth giving?
6. The page speaks only of comparing two variants. For a single figure, such as the build time in situation 2, should I also run it several times and give a spread, and should I list those runs in order?
7. Does "Put every figure beside the command that gave it" apply to figures derived by arithmetic, such as a ratio or an estimate, and if so what stands beside them: the commands of the measured inputs, or the sum itself?
8. Must an estimate name its assumptions (such as "the 1,000 files import like the one measured"), or only the figure and the sum it rests on, which is all the page asks?

### Questions asked by more than one reader

- Which variant opens each pair, and whether always opening with the same one biases the result (A 1, B 1): repaired by "each pair opened by the other variant than the last"; which one opens the first pair is then all the same.
- Whether a first, cold run counts (A 2, B 5; second pair B 3): stays, since whether a cold start belongs to what is measured depends on the order's question, and the runs are listed in the order they ran, so a slow first run shows.
- Whether a ratio answers "how much longer" (A 3, B 4; second pair A 3): stays, since the ratio is the result the page asks for, and nothing keeps a difference in seconds from standing beside it, as reader B gave.
- Whether a single figure that compares nothing needs several runs and a spread (A 4, B 7; second pair A 4, B 6): stays, since the rule on alternation and spread speaks of comparing two variants, and a single figure needs its command, which situation 2 checks.
- Whether "beside the command" holds in the summary too (A 5, B 8; second pair A 5, B 7): stays, since "every figure" takes in one in the summary, and both readers put the command there.
- Whether an estimate names its assumptions and a range (A 6, B 9; second pair A 6, B 8): stays, since "what it rests on" takes in an assumption, and both readers named it.
- What "one sitting" is (A 7, B 6): stays, since the page gives the drift of the machine's load as the reason, from which a runner judges what breaks a sitting.
- Which ratio is the result, such as the median of the pairs or the ratio of the sums (second pair A 2, B 1): stays, since the spread over the pairs shows how far these can lie apart, and the listed runs let a reader form each.
- Whether an odd number of pairs will do, in which one variant opens once more than the other (second pair A 1, B 2): stays, since the order may fix the number of runs, and both readers ran the five pairs that ten runs give.
