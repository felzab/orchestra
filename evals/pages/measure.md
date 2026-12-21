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

### Questions asked by more than one reader

- Which variant opens each pair, and whether always opening with the same one biases the result (A 1, B 1): open. The page fixes "the first, the second" in every pair, so a cost of running first falls on one variant alone; an order that swaps the opening variant from pair to pair would cancel it, and that change to the page waits for its own readers.
- Whether a first, cold run counts (A 2, B 5): stays, since whether a cold start belongs to what is measured depends on the order's question, and the runs are listed in the order they ran, so a slow first run shows.
- Whether a ratio answers "how much longer" (A 3, B 4): stays, since the ratio is the result the page asks for, and nothing keeps a difference in seconds from standing beside it, as reader B gave.
- Whether a single figure that compares nothing needs several runs and a spread (A 4, B 7): stays, since the rule on alternation and spread speaks of comparing two variants, and a single figure needs its command, which situation 2 checks.
- Whether "beside the command" holds in the summary too (A 5, B 8): stays, since "every figure" takes in one in the summary, and both readers put the command there.
- Whether an estimate names its assumptions and a range (A 6, B 9): stays, since "what it rests on" takes in an assumption, and both readers named it.
- What "one sitting" is (A 7, B 6): stays, since the page gives the drift of the machine's load as the reason, from which a runner judges what breaks a sitting.
