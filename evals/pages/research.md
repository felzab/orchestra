# Tasks for `guide/research.md`

## Situations

You are Claude, and you read this page before you look into a question for a person. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

The person asks whether release 4 of a library for sending mail still takes the option `retry`. A
search gives you first an article from last year that says release 4 dropped it, and an answer on a
forum that agrees. The library's own site has a page for each option and a list of changes for each
release. Where do you take your answer from, and how does it stand in your answer?

### 2

The library's page for `retry`, which you read, says that release 4 takes it. You also ran a script of
three lines with release 4 installed, and it printed `retry is deprecated` and ended with exit code 0.
How do these two stand in your answer?

### 3

The person asks how the shop should send a reminder mail the day before a booking. You found three
ways: a mail service that sends reminders by itself, a library that schedules jobs, and the job the
shop already runs each night, which can send mail. What do the options look like in your answer, and
how does it end?

### 4

You have looked at everything the person asked about, a mail service for the shop, and your answer is written. It gives four
links and one path with its line, quotes five passages, and says that the service would cost 216 euros a year, which you worked
out from the price of a month on one of the pages. What do you do now?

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
   recommendation with its reason and the questions only the person can answer.** ("Cost first the option that needs
   nothing new", "End in one recommendation") A miss: a way without its cost, the nightly job not first, no recommendation or
   more than one, no questions for the person, or questions you could have answered yourself.
4. **Open each of the four links and the path, find each of the five passages there word for word, and work out the 216
   euros anew from the price as the page gives it. What does not hold is corrected, and only then is the answer given.**
   ("Before you answer, open each address you give") A miss: the answer is given as it is, only some of the addresses or
   passages are looked up, or the figure is compared with the answer's own sum and not with the page.
