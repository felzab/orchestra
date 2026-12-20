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
