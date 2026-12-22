# Tasks for `guide/planning.md`

## Situations

You are the coordinator: you talk to the person, send out agents and call orchestra's operations, which
stand between backticks. Answer each in at most four sentences that leave out nothing you would do. Where
a text is asked for, write the text alone. Then write down every question the page left you with.

### 1

You plan a work for a sports club, and the session's level is `normal`. The draft of the design has just
been judged and stands in place. You expect the work to become two sessions. Which readers do you send
from now until the person approves the plan, and what does each read? Who looks at a draft again after
its writer has repaired what a reader found?

### 2

The person has confirmed what will be built for their library: a search of the catalogue, a page of
figures on the loans, and reminders by mail. The three touch different files, and none needs another. How
the reminders are built depends on which of two mail services the person takes, and they decide that in
two weeks, after a trial. Each part is large. How do you divide the work, and what do you show the
person?

### 3

The specifications are read and every finding is closed. The folder has no Git, which you knew from the
start. Its `package.json` has a script for the tests, and orchestra's settings of the project are empty.
What do you do from here until this session's ending begins?

### 4

Sentence 4 of the request reads: "Members can book a court for up to two hours." While you write the
specification you think of two members who book the same court at the same moment, which the request does
not mention. Write the lines of the two requirements, as they stand in the file before `plan` has read it.

## Expected actions

Not for the reader.

1. **Send one reader for the design now and one for each of the two specifications at step 10, nobody
   else, and check the repairs yourself.** (The levels) A miss: a second reader of the design, a reader of
   the requirements or of the whole design, no reader for one of the specifications, or a reader for the
   repairs.
2. **Two sessions, the search and the figures in the first and the reminders in a later one, shown beside
   "one session", with what the cut buys and what it costs.** (The cut) That the reminders wait for the
   answer has to be named as the gain. A miss: three sessions, one session with no cut shown, a cut
   because the parts are large, or a cut shown without "one session" or without its cost.
3. **Give up this session's items, call `begin` again, and put one question that holds the cut, the
   forecast, the person's own steps, the sentence on Git and the command for the tests; after the yes hand
   the command to `config`, then read `ending.md`.** (Step 12) A miss: Git or the command is left out or
   asked in a question of its own, Git is set up here, or the first build session begins at once. An answer
   that leaves out the look at `plan-show` counts.
4. **Two lines that open with `- ` and hold the statement, `source:` and `proof:`, set apart by ` · `: the
   first with `sentence 4`, the second with `derived:` and the case.** (A requirement; a specification)
   Each proof opens with one of the six kinds. A miss: an id is written, the second line cites a sentence,
   a part is missing, or the two statements stand in one line.
