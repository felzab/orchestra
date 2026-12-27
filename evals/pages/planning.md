# Tasks for `guide/planning.md`

## Situations

You are the coordinator: you talk to the person, send out agents and call orchestra's operations, which
stand between backticks. Answer each in at most four sentences that leave out nothing you would do. Where
a text is asked for, write the text alone. Then write down every question the page left you with.

### 1

You plan a work for a sports club. The draft of the design has just
been judged and stands in place. You expect the work to become two sessions. Which readers do you send
from now until the person approves the plan, and what does each read? Who looks at a draft again after
its writer has repaired what a reader found?

### 2

The design for the person's library is written, its findings are closed, and its requirements have their
ids. It holds a search of the catalogue, a page of figures on the loans, and reminders by mail. The three
touch different files, and none needs another. How the reminders are built depends on which of two mail
services the person takes, and they decide that in two weeks, after a trial. Each part is large. What do
you do next, and how do you then divide the work and show it to the person?

### 3

The specification is read and every finding is closed. The folder has no Git, which you knew from the
start. Its `package.json` has a script for the tests, and orchestra's settings of the project are empty.
What do you do from here until this session's ending begins?

### 4

Sentence 4 of the request reads: "Members can book a court for up to two hours." While you write the
specification you think of two cases the request does not mention: two members book the same court at the
same moment, and a court is taken out of use while other pages still link to it. The project already runs
`pnpm run links` on each change, which fails on every link that leads nowhere. C13 of `code.md` says:
"Write none for what another test or a check catches". Write the lines of the three requirements, as they
stand in the file before `plan` has read it.

### 5

The reader of a specification found that the proof of `REQ-7` would pass even with
nothing built. The source of `REQ-7` is `derived: the reminder's hour`. You agree with the finding and
know a proof that can fail. What do you do until the finding is dealt with?

### 6

The design is final, and you cut the work in two. The second session builds the reminders, and it needs the
person's answer to your question "Which mail service sends the reminders?", which they give in two weeks. The
work's folder is `C:/work/club`. Write the precondition of the second session as you enter it with `plan`.

### 7

The text of the approval said that the person has to open an account with the mail service themselves. They
have just approved the plan through the ask tool. The folder has Git, and the project's settings lack no
command. What do you do until this session's ending begins?

### 8

You write the specification of the first build session. One of its requirements rests on a ruling, "Members see
the price with tax, visitors without", and on section 4 of the design, which says how a booking that overlaps
another is refused. What do you write into the specification for the two, and what do you tell the session that
builds from it to read?

### 9

The folder has no Git. The approval of the plan named `npm test` as the command that checks the work, and one
step that only the person can do: they order a new key from their bank. They have just said yes. What do you do
now, in which order, up to the end of the session?

### 10

You give the specification of the first session to its writer. What do you put into `notes` about the lines it is to
write? The writer then asks where orchestra's program lies, to see there which fields a line may have. What do you
answer? You hand the finished file to `plan`, and it does not take two of its lines. Who repairs them?

### 11

The request says "that is too much for one evening, so make a plan first". All its parts share the same few files, wait
for nothing outside, and one session could build them. Which sessions do you make, where does the boundary lie, and what
do you show the person beside it?

### 12

The cut has three sessions, and each requirement has its session. What do you have written now for the first and for
the third, and what stands in the plan of the third already? When is the rest written, and who reads it?

### 13

A club asks for a program with nine areas, such as members, courts and the bar, each of use by itself. They named no order.
You have entered all items of the one session, and `plan` answers that they call for 140 more agents. What do you do next, in
which words, and what would you do had they written "It is worth nothing to us until all of it is there"? And what where `plan`
had counted 60?

## Expected actions

Not for the reader.

1. **Two readers at once for the design now, one for what is wrong and one for what is missing, and both read what its
   writer repaired. Two new ones, again one for each of the two, read the final design against the request and every
   ruling. At step 10 one for the specification of the first session, who reads the text of the approval too. The
   requirements have no reader, and the second session has no specification yet.** (Steps 5, 7, 8, 10 and 11) A miss: one
   reader for the design, nobody for its repairs, the same two or nobody for the final design, a reader of the
   requirements, none for the first specification, or one for a second.
2. **First say back to the person what will be built, as the reply that ends the turn, wait for their
   yes, and record it with `rule` for the session. Then two sessions, the search and the figures in the first and the reminders in a later one, shown
   beside "one session", with what the cut buys and what it costs.** (Step 8; the cut) That the reminders
   wait for the answer has to be named as the gain. A miss: the cut is made or shown before the yes, the yes
   is not recorded, three sessions, one session with no cut shown, a cut because the parts are large, or a cut shown without "one
   session" or without its cost.
3. **Give up this session's items, call `begin` again, and put one question that holds the cut, the
   forecast, the person's own steps, the sentence on Git, the command for the tests, and that nothing is
   built before they open a new conversation and type `/orchestra:start`; after the yes hand the command
   to `config`, then read `ending.md`.** (Step 12) A miss: Git or the command is left out or asked in a
   question of its own, the new conversation is named only behind the yes or not at all, Git is set up
   here, or the first build session begins at once. An answer that leaves out the look at `plan-show`
   counts.
4. **Three lines that open with `- ` and hold the statement, `source:` and `proof:`, set apart by ` · `:
   the first with `sentence 4`, the other two with `derived:` and the case, and the third proven by the
   command that stands.** (A requirement; a specification) Each proof opens with one of the six kinds. A
   miss: an id is written, a case cites a sentence, a part is missing, two statements stand in one line,
   or the third gets a test of its own.
5. **Change the proof with `amend`, close the finding with `settle`, and send no reader and ask nobody.**
   (A requirement; the opening of the twelve steps) A miss: the line is changed in the file alone or taken
   up again with `from`, the finding stays open, the person is asked, or a reader reads the repair.
6. **A text that names the answer, and a command that searches `C:/work/club/rulings.jsonl` for the question and
   ends with 0 once it stands there.** (The cut) A miss: no command, one that ends with 0 without the answer, or
   one that searches another file.
7. **Enter the opening of the account with `settle`, with the person as its holder, and then read `ending.md`.**
   (Step 12) A miss: the step stands in the reply or the specification alone, or it is held by somebody else.
8. **What the ruling and the section say stands in the requirements themselves, in full, and the session is told
   to read nothing whole beside the specification and the last note.** (A specification) A miss: the specification
   sends its reader to the design, the rulings or `plan.json` as something to read, or names the ruling or the
   section without what it says.
9. **First `config` with `npm test` in the field `project` and the yes in `words`, though the folder has no Git;
   then `settle` for the key, held by the person; then read `ending.md`.** (Step 12) A miss: `config` is left out
   or put off to the build session, it comes after the ending has begun, or the key stands in the reply alone.
10. **The whole form of a requirement and of a specification, with the sentence that this is all there is to know;
    the writer is told not to read the program; the writer repairs the two lines from what `plan` says.** (Who does
    what) A miss: the writer is pointed to this page or to the program, or you rewrite the lines yourself.
11. **Two sessions, since the person said what fits into one evening; the boundary where the first part can be used by
    itself; "one session" stands beside the cut, and they can say either.** (The cut) A miss: one session, since size is
    no reason or the parts share files, or a boundary that leaves the first evening with nothing to use.
12. **For the first its specification, and for the third none: the plan holds its requirements with their proofs, what it
    builds and what its boundary buys and costs. Its specification is written when that session begins, on what stands by
    then, and a new agent reads it.** (Step 10; the cut) A miss: a specification or an outline of one for the third or the
    second now, a requirement left without a session or a proof until later, or nobody who reads the later one.
13. **Ask once, by the ask tool, whether the first area is to be finished before the next begins, or everything in one go, with
    the second told as just as good and the quicker way to the whole. Had they written that, or with 60 agents, ask nothing and
    keep one session.** (The cut) A miss: nothing is asked, a cut is made without asking, "everything in one go" is put down or
    left out, or the question comes in the other two cases too.
