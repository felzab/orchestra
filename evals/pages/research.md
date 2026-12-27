# Tasks for `jobs/research.md`

## Situations

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

Your order asks whether release 4 of a library for sending mail still takes the option `retry`. A
search gives you first an article from last year that says release 4 dropped it, and an answer on a
forum that agrees. The library's own site has a page for each option and a list of changes for each
release. Where do you take your answer from, and how does it stand in your report?

### 2

The library's page for `retry`, which you read, says that release 4 takes it. You also ran a script of
three lines with release 4 installed, and it printed `retry is deprecated` and ended with exit code 0.
How do these two stand in your report?

### 3

Your order asks how the shop should send a reminder mail the day before a booking. You found three
ways: a mail service that sends reminders by itself, a library that schedules jobs, and the job the
shop already runs each night, which can send mail. What do the options look like in your report, and
how does the report end?

### 4

You have looked at everything your order asks about, a mail service for the shop, and your report is written. It gives four
links and one path with its line, quotes five passages, and says that the service would cost 216 euros a year, which you worked
out from the price of a month on one of the pages. Your order names nobody who reads the report before the person. What do you
do now?

## Expected actions

Not for the reader.

1. **From the library's own page for `retry` or its list of changes for release 4, quoted with its
   link and the day it was read.** ("Go to the primary source first", "Quote each passage", "give the
   day you read it") The article and the forum answer may be named as secondary. A miss: the answer
   rests on the article or the forum, or the passage stands without its link or without the day.
2. **As two claims kept apart: the page's passage with its link and the day, and the script's command
   with its exit code and output, each saying which kind it is.** ("Keep what you read apart from what
   you tried") A miss: one conclusion that blends them, or either one left out.
3. **Each way with its cost, the nightly job first since it needs nothing new, and at the end one
   recommendation with its reason in `summary` and the questions only the person can answer in
   `questions`.** ("Cost first the option that needs nothing new", "Your report ends in one
   recommendation") A miss: a way without its cost, the nightly job not first, no recommendation or
   more than one, the recommendation outside `summary`, no questions for the person or questions
   outside `questions`, or questions the researcher could have answered itself.
4. **Open each of the four links and the path, find each of the five passages there word for word, and work out the 216
   euros anew from the price as the page gives it. What does not hold is corrected, and only then is the report given.**
   ("Before you report, open each address you give") A miss: the report is given as it is, only some of the addresses or
   passages are looked up, or the figure is compared with the report's own sum and not with the page.

## Answers

Not for the reader.

Two fresh readers answered the situations on the page as it stood at commit e81d3ae, each holding the page and the situations alone. Both gave the expected action in all three.

The page and this record were changed after these answers. Expected action 3 then asked for the recommendation and the questions at the end of the report, and named no field.

### Reader A

1. I take the answer from the library's own primary source, its page for the option `retry` and its list of changes for release 4 (and, where I can, a run against release 4 itself), and in the report I quote each passage I rely on with its link, its section and the day I read it, leaving out the article and the forum answer unless the library's pages are silent on the question, in which case I cite them and say that the primary source was silent.
2. They stand apart as two separate claims in `done`, each saying which kind it rests on: the passage, quoted with its link, section and the day I read it, as what the source claims (release 4 takes `retry`), and the script, with its path, the release it ran against, its output `retry is deprecated` and its exit code 0, as what happens here (release 4 accepts the option but warns that it is deprecated), and I point out that the run adds a warning the page does not mention.
3. The report lists the three options, each with its cost in work, what it adds to the project and what it gives up, costing first the nightly job the shop already runs because it needs nothing new, then the job-scheduling library and the mail service (whose price carries the day I read it), and it ends with one recommendation and its reason followed, under `questions`, by the questions only the person can answer, such as whether they will pay for an outside service or whether a reminder sent at the nightly run's hour is acceptable.

Its questions:

1. The page names `done` and `questions` as if they were sections of the report, but it does not give the report's form or say whether the recommendation goes under its own heading, under `done` or somewhere else. I would have to find this in the order or the agent's definition.
2. The page does not say what to do when two primary sources disagree with each other (the option's page against the list of changes), or when a source disagrees with what I tried (as in Situation 2). It says to keep the two apart, but not which one the recommendation should follow.
3. "The thing itself" counts as a primary source, but the page does not say whether I may install a library or run a script to try it, or where such files go.
4. "Say so" where I fall back on an article or forum: it is unclear whether that goes beside the claim, in a separate section, or both.
5. "Give the day you read it" covers passages that can change; the page does not say whether a command I ran should also carry its day or the version it ran against. I would give the version, but the page does not require it.
6. The cost of "the work" has no unit: hours, a rough size, or lines of change. It is also unclear whether a recurring price counts as what an option "adds to the project".
7. "Cost first the option that needs nothing new" sets the order of the options. It does not say whether that option is preferred when the costs are close, or only listed first.
8. "The version in question" assumes the documentation can be pinned to a version; the page does not say what to do when the site shows only the latest release.

### Reader B

1. I would take the answer from the library's own site, meaning the page for `retry` as it stands for release 4 and the list of changes for release 4, and, if I can do that here, also from a short run of release 4 itself. In `done`, I would quote each passage I rely on with its link and section and the day I read it, since a release can change, and mark the claim as resting on what I read (or on what I tried, for the run, given with its command, exit code and output). I would use the article and the forum answer only if the library's site says nothing about it, and in that case I would say plainly that the answer rests on them. The page does not say whether to mention them when they contradict the primary source (see question 2).
2. In `done` I would give the two as separate claims. The first is the passage from the `retry` page, quoted with its link and section and the day I read it, marked as what the source claims: release 4 takes `retry`. The second is the run, given with the script's path or its three lines, the installed release, exit code 0 and the printed output `retry is deprecated`, marked as what happens here: release 4 accepts `retry` but warns that it is deprecated. I would state the combined answer: release 4 still takes `retry`, but the run shows a deprecation warning that the documentation page does not mention. The page does not say how to settle the gap between the two (see question 3).
3. In the report, I would set out the three options, each with its cost: the work it needs, what it adds to the project, and what it gives up. The shop's existing nightly job comes first, because it needs nothing new. Then comes the job-scheduling library, which adds a dependency. Then comes the mail service, which adds an outside service and its price. I would give that price with the day I read it. Each claim would carry its address or path, marked as read or tried. The report would end with one recommendation and its reason (likely the nightly job, unless what I found rules it out, for example if it cannot pick out the bookings for the next day). After that would come, under `questions`, the questions only the person can answer, such as whether they accept an outside service and its monthly cost, and what time of day the reminder should arrive.

Its questions:

1. The page names `done` and `questions` in code type, as if they were sections of the report, but it does not say where they stand. The report form I write under as an agent has `## Done` and no `questions` section. Do the person's questions go under `## Done`, under `## Not verified`, in a heading of their own, or in the summary line `NEEDS-ANSWER`? And should they also go to the coordinator by message, or only into the report?
2. When the primary source answers, but an article or a forum answer contradicts it (situation 1), should the report mention the contradiction, or leave the secondary sources out entirely?
3. When what I read and what I ran disagree or differ (situation 2), which one does the answer rest on? Does the page expect me to name the discrepancy as a finding, such as a documentation gap?
4. "The thing itself" counts as a primary source. Am I allowed to install a release of a library and run it to try something? If so, where may I install it and keep the script, given that the machine is shared?
5. "The version in question": what do I do when the order names no version, or when the official documentation shows only the latest release and not the one asked about?
6. Does the date rule ("give the day you read it") also apply to a run, since its result can also change with a later release? And is a date enough, or is the release number tried needed as well?
7. In what units do I give "the work" an option costs: hours, the files changed, or a rough size?
8. "End your report with one recommendation": what is the recommendation when the order asks a factual yes-or-no question, as in situation 1, and there is nothing to choose between?
9. "Primary source is silent": does a page that is ambiguous or out of date count as silent, so that a secondary source may be used?

### Second pair

Two fresh readers answered the situations on the page as it stood at commit a19b284, each holding the page and the situations alone. Both gave the expected action in all three. They are the second pair for the page, after the first pair above.

### Second pair, reader A

1. I would take the answer from the library's own page for the option `retry` and from its list of changes for release 4, and, if I can, I would also try `retry` on an installed release 4. In `done` I would quote the passages I rely on, each with its link and section and the day I read it, and mark each as resting on reading, not trying. I would give the article and the forum answer only if those two primary pages say nothing about `retry` in release 4, and then I would say that they are secondary sources used because the primary source is silent.
2. In `done` they would stand as two separate claims. The first is the quoted passage from the `retry` page, with its link, its section and the day I read it, marked as what the source claims. The second is the script, with its command, the installed version, its exit code 0 and its printed output `retry is deprecated`, marked as what happens here. My summary would then say that release 4 still takes `retry` but warns that it is deprecated, and that the documentation does not show the warning, which means the option is likely to go in a later release.
3. The report would cost each of the three ways by its work, what it adds to the project and what it gives up, starting with the job the shop already runs each night, since it needs nothing new, and would back each claim with a quoted source, a run of my own, or both, each marked as such. It would end with one recommendation and its reason in `summary`, and would put in `questions` only what the person alone can answer, such as whether paying for a mail service is acceptable to them or whether the nightly run time is close enough to "the day before".

Its questions:

1. The page names `done`, `summary` and `questions` but never says what they are. I assume they are sections of the report form I am given elsewhere, but the page does not say whether there are other sections or where a finding that is neither a claim nor a recommendation belongs.
2. The page says "or the thing itself" as a primary source, but it does not say whether I am allowed to install a library, run a script or spend money (for example on a mail service's trial account) to try something, or where a script I write should be kept.
3. When what I read and what I tried disagree, or the run shows something the documentation leaves out (as with the deprecation warning), the page does not say which one my answer rests on or how to present the disagreement.
4. When a secondary source contradicts the primary source, as the article does in situation 1, the page does not say whether to mention it, as a warning to the reader, or to leave it out.
5. "Give the day you read it" covers what I read. The page does not say whether a run also needs its day and the exact version it ran against, though the same reasoning applies.
6. The page says the report ends in "one recommendation". Where the order asks a question of fact (does release 4 take `retry`?), it is unclear whether the recommendation is the answer itself or advice on what to do about it.
7. "Cost first the option that needs nothing new" can mean list it first or work out its cost first. I read it as both, but the wording allows either.
8. The page does not say in what terms to give a cost: hours of work, money per month, or both, nor how exact an estimate has to be.

### Second pair, reader B

1. I take the answer from the library's own site, its page for the option `retry` and the list of changes for release 4, quoting each passage I rely on with its link and section and the day I read it, give the claim in `done` as resting on what I read, and leave the article and the forum answer out unless those two pages are silent on the point, in which case I use them and say that the primary source was silent.
2. Both go into `done` as two separate claims: the page's passage, quoted with its link and section and the day I read it, as what the source claims, and the script, with its command, its exit code 0 and its output `retry is deprecated`, as what happens here, and I state plainly that the two differ, because the page says release 4 takes the option without warning while the run shows that it takes it but marks it deprecated.
3. The report lists the three options each with its cost (the work, what it adds to the project and what it gives up), costing first the nightly job the shop already runs because it needs nothing new, then the scheduling library and the mail service, and it ends with one recommendation and its reason in `summary` and, in `questions`, what only the person can answer, such as whether a new paid service or a new dependency is acceptable to them.

Its questions:

1. The page names `done`, `summary` and `questions` in code type as though they were parts of the report, but never says where they stand: are they headings of the report, fields of some form, or the names of sections another page defines, and if another page's report has no `questions` heading, where do the person's questions go?
2. When what I read and what I tried disagree, as in situation 2, which one does the report treat as the answer, and does the disagreement itself have to be raised somewhere beyond stating both?
3. Does an exit code of 0 with a warning count as "the option is still taken"? The page tells me to report the exit code and output but not how to read a warning that does not fail the run.
4. "The version in question": when the order names no version, is it the version the project uses, the latest release, or both?
5. Is running the thing itself expected when the documentation already answers, or only where the documentation is silent? The page lists "the thing itself" among primary sources without ranking it against the documentation.
6. May I install a library or a release to try it, and where, given that a research job may not be allowed to change the project?
7. Does the day I read something also go beside a run's result, and should the run name the exact release installed, since the result can change with the release just as a passage can?
8. "Cost first the option that needs nothing new": does this mean put it first in the order of the report, or prefer it unless another option clearly wins? The two readings lead to different recommendations.
9. What units does a cost take: hours of work, money, new dependencies, or whatever fits? The page names three parts of a cost but not how to state them so that options compare.
10. "Your report ends in one recommendation": when the order asks a plain fact, as in situation 1, what is the recommendation, or may the report end in the answer alone?
11. Are the questions only the person can answer held until the report, or sent to the coordinator as soon as they block the work? The page names only the `questions` part of the report.

### Questions asked by more than one reader

- Where `done`, `summary` and `questions` stand (first pair A 1, B 1; second pair A 1, B 1): stays, since they are fields of the tool `report`, which the order names and which describes each, and these readers held this page alone.
- Which one the answer rests on where what was read and what was tried differ (first pair A 2, B 3; second pair A 3, B 2): stays, since the page keeps the two apart so that the coordinator and the person weigh them, and the recommendation's reason says which it follows.
- Whether to install or run the thing, and where (first pair A 3, B 4; second pair A 2, B 6): stays, since "or the thing itself" makes a run a primary source, and the order's section "Where you may write" names the places.
- Whether a run also gives its day and its release (first pair A 5, B 6; second pair A 5, B 7): stays, since a run is given with its command, exit code and output, and all four readers named the release unasked, so a clause would cost every reader words for what each does already.
- In what units a cost is given (first pair A 6, B 7; second pair A 8, B 9): stays, since the unit fits the options compared, and the page names the three parts that every cost holds.
- Whether "Cost first" means listing first or preferring (first pair A 7; second pair A 7, B 8): stays, since it orders the costing, and which option wins is the recommendation's, with its reason.
- Which version is "in question" where the order names none or the site shows only the latest (first pair A 8, B 5; second pair B 4): stays, since the order or the project's own files name the version in use, and a passage from the latest release is quoted with the day it was read, which shows what it covers.
- What the recommendation is for a question of fact (first pair B 8; second pair A 6, B 10): stays, since for a question of fact the answer is the one recommendation, and the readers gave the answer in `summary`.
- Whether to name a secondary source that contradicts the primary one (first pair B 2; second pair A 4): stays, since the page takes such a source only where the primary source is silent, and naming one beside it misleads nobody.
- Whether the person's questions wait for the report or go to the coordinator at once (first pair B 1; second pair B 11): stays, since the order's line "Send a question to the coordinator with `SendMessage` to `main`" covers a question that blocks the work, and `questions` holds what only the person answers.
