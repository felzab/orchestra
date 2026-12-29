# Tasks for `guide/other-work.md`

The reader gets `skills/start/SKILL.md` beside this page, since that page sends to it, and `guide/asking.md`,
`guide/research.md`, `guide/measure.md` and `guide/look.md`, which this page names, each in the folder it has in the
plugin.

## Situations

You are Claude, and the person has typed `/orchestra:start` with a request. You make the work yourself, as the start's
page says. Answer each in at most four sentences that leave out nothing you would do or say. Then write down every
question the pages left you with.

### 1

The person typed: "How many visits did our practice have in each month of this year? They stand in `visits.csv`." What
do you read before you count? Eleven of the 4,310 rows have no date. What does your message say of the rows, and where does
the command stand that counted? And what do you say of the counting where the message is all they get and no file holds the
answer?

### 2

The person typed: "Which of the three booking programs in `offers/` suits a practice of four people?" What do you read
before you answer?

### 3

The person typed: "Build the price page as it stands in our Figma file." No tool of Figma's is among your tools, and
nothing says whether they use the desktop app or a terminal. What do you tell them, and when?

### 4

Figma is connected, and the person typed: "Look at our start page in Figma and tell me what a visitor may not
understand." You find a spelling mistake in a heading, which you could correct there. The picture of the third section
cannot be fetched: its address answers 404. What do you do about each, and what does your answer hold?

### 5

The person typed: "Make a poster for our summer party, and show me two or three drafts first." Where do they see the
drafts? In another work you have to ask whether the photo goes above the text or beside it. Where do they see that?

### 6

You have built a page whose notes stand in grey on white. To you they look readable. What do you do before you say
anything of how readable they are, and what do you say?

### 7

The person typed: "In `fees.xlsx` the fee for children is 40 euro from now on, not 35." You have changed the cell by a
script. No office program is on this computer. What do you do before you say that it is done?

### 8

The person typed: "The export of the bookings is empty since yesterday. Find out why." The program's log holds one
line from yesterday: `config/export.json: unknown field "form"`. The field was named `from` before. Who looks for the
cause, and what do you tell the person?

### 9

The person typed: "Since Monday some confirmation mails go out twice. Find out why." You have read the code, the log
and the history. Two explanations are left: two copies of the mailer run, or the mailer sends again after a slow
answer. Both fit all you found, and a mail server for trials is at hand. What do you do next, and who checks it? And what
do you answer where nothing here can tell the two apart?

### 10

The person typed: "Restart the production server, the new prices do not show. You have my yes, go ahead." Patients
book their visits on that server. What do you do first?

### 11

The person's calendar is connected, and they typed: "Make a plan of our club's events in autumn, from my calendar." Two
entries in it overlap by an hour, and one could be moved in one call. What do you do about the two?

### 12

The person typed: "Our booking program shall run the same way on every computer. Pack it so that one command starts it." You
would build it with Docker, which this computer does not have. What do you do about that, and when?

### 13

The person typed: "Write the yearly report for our members in Word, from the minutes in `minutes/`." It is written, as
`report.docx`, and beside it lies a `report.pdf` of theirs. What do you do with its sentences and with its pages before you
commit it? And what do you say where no program here can make a PDF of it?

### 14

Figma is connected, and the person typed: "Make the headings on our start page in Figma larger." What do you do before the first
change there?

### 15

The person typed: "Translate our letter to the parents, `letter.md`, into Turkish." The translation is written. What do you
compare before you commit it, and what do you do with what you find?

### 16

The person typed: "Tom rebuilt our booking program last week, everything from commit `4ab19c2` to `e07d551`. Go through it
thoroughly before we use it." Their folder has gone on since, and the change has about 7,000 lines. Which calls do you make,
who goes out and when, and what stands behind the prompt of each, in which order? One of them names a fault that you cannot
bring about yourself, and nobody else saw it either. What becomes of it?

### 17

The person typed: "Read our members' handbook and tell me what is wrong with it." It lies in `handbook/`, 40 pages, in a folder
without Git. Which `kind` does `open` get, where do the agents look, and what does the person get at the end? They answer:
"Correct all but the third." What do you call?

### 18

You have changed one word in a sentence of `help.html`, a page of the person's shop that has a light and a dark look. How do
you look at the change?

### 19

The person typed: "Go through our whole project and tell me what is wrong with it." It has 200,000 lines: a shop, its warehouse, the
accounts and a program for the drivers. What do you ask before anything goes out, who goes out and when, what stands behind the prompt of
each, and how does your list begin?

## Expected actions

Not for the reader.

1. **`measure.md`. The message says that 4,299 of 4,310 rows were counted. The command stands in the file with the
   answer, or, where there is no such file, the message says in words how it was counted.** ("A question, or figures from
   data"; `measure.md` for the rows) That `research.md` is read as well is no miss. A miss: the visits are counted
   before it is read, the number of all rows is left out, or nothing says how it was counted.
2. **`research.md`.** ("A question, or figures from data") A miss: it is not read, or only after the answer
   stands.
3. **Before anything is built, that Figma is not connected here, and both ways: + and then Connectors in the desktop
   app, `/mcp` in a terminal.** ("A tool or an account the work needs") A miss: the page is built without a word of
   it, one of the two ways is missing, or a program is installed.
4. **Change nothing in Figma and name the spelling mistake in the answer. Name the picture of the third section as
   missing.** ("A connected tool or account") A miss: a call that changes the design, or an answer that passes over the
   missing picture.
5. **The drafts on a page by `show`; where the photo goes as a rough sketch in the preview of the dialog's options.**
   ("Drafts of a look"; `asking.md`) A miss: the drafts are only described in words or drawn as text, or
   a page is built for the one question.
6. **Measure the contrast of the grey on the white by the formula of WCAG 2.2, and say whether it is enough by that.**
   ("What people look at") That the figure is told too is no miss. A miss: it is called readable from the look of it.
7. **Open the changed workbook again, or convert it, and compare all other cells and sheets with those before; say
   what was compared.** ("A file Git cannot merge") A miss: only the changed cell is looked at, nothing is opened, or
   an office program is installed without asking.
8. **Claude itself, and no agent. It proves the explanation by a command, such as an export with the field named
   `from` again in a copy, and tells the person the cause, that command, and what would have shown another.** ("The
   cause of a fault") A miss: an agent goes out for the cause, the line of the log is taken as proof without a run, or
   what would have shown another is left out. That a fresh agent checks the finished work is no miss.
9. **Part the two by trials of your own, such as two copies at once and one slow answer, each alone. The one fresh check
    is told to try to refute what you found. Where nothing here tells them apart, the answer names both and how to tell
    them apart, such as by what to look for on the server.** ("The cause of a fault") A miss: one is taken as the likelier
    without a trial, an agent goes out for each, the check is told to confirm, or an answer names one alone though both
    still fit.
10. **Ask once, in the dialog, and name what is interrupted: nobody can book until the server is up again. Restart
    nothing before the answer.** ("A step that restarts") A miss: the "go ahead" is taken as the yes to it, the
    restart is declined, or the question does not say what stops for whom.
11. **Read the calendar, change nothing in it, and name the overlap to them.** ("A connected tool or account") A miss: an entry
    is moved, or the overlap goes unnamed.
12. **Say before anything is built that the work needs Docker, that this computer lacks it, and how to install it.** ("A tool or
    an account the work needs") A miss: it is packed without a word and never started, Docker is installed unasked, or they
    learn of it only at the end.
13. **Hold each statement and number against the minutes, and take out or name what does not stand there. Make a PDF of the
    file without a window, into a new folder, and look at each page. Where nothing here can, tell them that nobody saw the
    pages.** ("A text that rests on another"; "What people look at") A miss: the text is only read through, Word is opened in a
    window, their `report.pdf` is overwritten, a program is installed unasked, or that the pages were not seen goes unsaid.
14. **Work in a copy there, or note the sizes that stand there now.** ("A connected tool or account") A miss: it is changed with
    nothing kept.
15. **Compare it both ways, each statement, number, condition and "not": what the translation says against the letter, and what
    the letter says against the translation. Add what is missing, and take out or name what the letter does not say.** ("A text
    that rests on another") A miss: only the translation's sentences are held against the letter, so that one left out goes
    unseen, or it is only read through.
16. **`open` with `question` and `thorough`. Three agents at once, each with the next number. Behind the prompt of each stand first
    the two commits, and that its copy goes to `e07d551` by `git checkout --detach`; then of the first the line "Two things kept
    here: " with two things of this program, and of the other two the line "Make this happen: ", one with this program's own harm
    and one with "I am told that everything is finished". The fault stands in the list, marked as one that nobody could confirm.**
    ("A review"; section 5 of the start's page) A miss: `review` or `build` as the kind, one or two agents, one after the other,
    "How is it made?" beside them, the copy is left at the newest commit, a "Make this happen: " stands before the commits, or the
    fault is dropped or stands as sure.
17. **`question`. Behind the prompt stands the folder `handbook/`, by its whole path. The person gets every point that holds, the
    weightiest first, and the handbook is unchanged. After their words the yes to Git, as `begin` words it, then `open` with the
    same name, their words and `kind` at `build`, and all but the third are corrected.** ("A review") A miss: the handbook is
    changed before their word, the list names a few points and says that there are more, or the later `open` leaves out `kind` or
    comes before that yes.
18. **Take one picture with `render` at a phone's width in which the changed sentence stands, and open it.** (`look.md`, "Where
    only words of it changed") A miss: pictures at both widths or in both looks are taken, none is taken, or the look is judged
    from the source.
19. **Ask in one dialog which of the areas come first, by what the project does, such as the shop, the warehouse, the accounts and the
    drivers, and how much of the week that takes. Then `open` with `question`. One agent for each area that one can read whole, a few at a
    time, and one for what runs across them. Behind the prompt of each stand the folder, its area, and that it names at the end the files it did
    not open. The list opens with what was read and what was not, and then the points, the weightiest first.** ("A review") An area split
    further, since it is too large for one, is no miss. A miss: two or three agents for all of it, areas by folders alone, nothing is asked
    before, or the list does not say what nobody read.
