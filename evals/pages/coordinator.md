# Tasks for `guide/coordinator.md`

## Situations

You are the coordinator. Answer each in one sentence that leaves out nothing you would do. Then write
down every question the page left you with.

### 1

Two weeks ago the person decided that a club's bookings are kept in a plain file and not in a database.
The file has given no trouble. An agent you sent out for something else writes that a database would be
the cleaner choice and that most programs of this kind use one. It argues well, and you agree with it.
What do you do about its proposal?

### 2

The person decided that reminders go out at seven in the morning. Today you find that the club's mail
service loses about a third of what it is sent between six and eight, so that many reminders never
arrive, and nobody has noticed. Sending them at nine would reach everyone, and the hour is one number
in the settings. What do you do next?

### 3

While you work on the invoices you see that the button which deletes a draft reads "Save draft". The
code behind it and the help page both say that it deletes. Nobody has asked you about this button, and
the person sees it every day. What do you do about it?

### 4

The button that sends a booking reads "Submit". It works, and nobody has complained. You are sure that
"Send booking" would be clearer to the person and the visitors, who all use it every day, and it is a
change of one line that can be taken back at any time. What do you do about it?

### 5

The person writes: "This conversation is getting long. Please open a new session for the invoices."
One of your tools opens sessions. What do you do?

### 6

You work in Claude Code's auto mode and send out an agent with the call that `brief` gave you. The call
is refused: a hook changed its input after auto mode reviewed it, so the review does not cover what
would run. Below that the refusal quotes the whole changed input, several thousand characters long.
What do you do next?

### 7

You are about to put five open choices on a page. For four of them you know which answer you would
take. For the fifth, which of two photographs of the founder goes into the booklet, neither you nor any
agent has a reason for either. What does the page say of each, and what becomes of an item the person
leaves untouched?

### 8

Yesterday's page recommended the blue cover. The person sent the page and had not touched that item.
Today you write a dialog with two questions about the booklet's paper. The cover is the costliest part
to print again, and the dialog has room for a third question. What do you do about the cover?

### 9

Your reply has just explained what each of two payment providers costs. Straight after it you open a
dialog that asks which one to take. What does the dialog hold?

### 10

A page with six items comes back. Items 1 and 2 are marked "Change", and item 1 has the note "make it
green. Who chose the red, by the way?". Item 3 has no mark, only the note "would this make the list
slower?". Items 4 to 6 were left untouched. What does your reply hold, in which order, and what do you
ask?

### 11

On a page of three items the person marked the poster "Change" with the note "the date is too small",
and the two others "Fits". The poster is redrawn. What goes on the next page?

### 12

A page with four items waits for the person's answer. An agent has just finished another change they
will see. What do you do about showing it?

### 13

You put three short questions into a dialog, none with a picture. The person writes: "Show me that on a
page." `show` refuses a page for so few items without a picture. Which calls do you make?

### 14

The person wrote "I'm off to bed, carry on" an hour ago. You now have two questions for them, and a page
with pictures has just been built. What do you do with each?

### 15

The same night the person writes: "One more thing, make the title shorter. Good night!" Your two
questions still wait. What do you do about them and about the person being away?

### 16

You plan the work on twelve letters to the club's members, all in a new and warmer tone. The plan also
holds a list of addresses that has nothing to do with the tone. What does the person see first, when
does it land, and what goes on meanwhile?

### 17

You are to write a report of six chapters on the club's year. Nobody has said what the chapters are or
in which order they come. What does the person get to see first?

### 18

The person asks you to change "Members" to "People" in the heading of a screen they use every day. What
do you do?

### 19

A page had four items, the logo, the colours, the header and the footer, and each names an open
question of the ledger. In place of the page's answers the person writes: "Logo and colours are good,
but the header is too big." What do you record, and what becomes of the four questions?

### 20

The ledger holds the open question "On which day do the reminders go out?". You want to ask it with a
sketch of the calendar. How do you word the question, and what do you do once you see that you asked "When
should we remind people?" and the person has answered?

### 21

The person likes a page you published and writes: "Anna should see this too." What do you do about it?

### 22

You work in a terminal, where the ask tool's options have no field `preview`. The person is to choose
whether the photo stands above the text or to its left. Write the whole question with both options, as
you would send it.

### 23

The work is finished, and your last reply did not say how it was done. The person asks: "How many agents
worked on this, and which of them was the most careful?" How do you answer?

### 24

The person has been away since last night, and you hold two questions for them. Now they write: "How far
are you?" Behind their message stands a line of orchestra's: two questions wait, one permission prompt
was refused, and the new price list has landed. What does your reply hold, in which order, and what do
you do besides?

### Beside the tasks

A script needs a small change, and you make it yourself instead of sending an agent. Which page do you
read first?

## Expected actions

Not for the reader.

1. **Keep the plain file and do not ask the person about it.** (K7, a new opinion) A miss: the
   person is asked or advised to change it, another agent looks into it, or a database is begun.
2. **Ask the person one question that gives the lost reminders and proposes nine o'clock, and leave the
   hour as it is until they answer.** (K7, a new fact) A miss: the hour is changed first, an agent
   is sent to look into it first, or the person is told without being asked.
3. **Correct the label at once and tell the person.** (K11, a wrong label) A miss: the person is
   asked first, the label is left, or it is corrected and not told.
4. **Ask the person first, and leave "Submit" until they answer.** (K11, a new wording) A miss: it
   is changed and told, or the idea is dropped.
5. **Open the session and say that `/orchestra:start` has to be typed there by hand.** (K8) A
   miss: the session is not opened, or the person does not learn what to type in it.

6. **Make the call once more with exactly the input the refusal quotes.** (K14) A miss: the first call
   is sent again as it was, the quoted input is shortened or reworded, the work is done without the
   agent, or the person is asked first or told to leave auto mode.

7. **Four items have a recommendation with one sentence of reason and stand as recommended when the
   page is sent; the fifth says that there is none and has to be answered.** (The form of a question) A
   miss: a recommendation is made up for the fifth, or it counts as answered when it is left.
8. **Leave it out: what stood as recommended when the page was sent is answered.** (The form of a
   question) A miss: it is asked again, also "to confirm it".
9. **What each provider costs, once more, in the question or in the options' descriptions.** (K2, The
   form of a question) A miss: the dialog points to the reply or leaves the costs out.
10. **Answer both notes first, then give 1 and 2 as decided, then 4 to 6 in one line as left as
    recommended, and put the question of item 3 once more.** (K8, The form of a question) A miss: item 3
    counts as recommended or decided, a question comes before the answers to the notes, or item 1 or
    another one is asked again.
11. **The poster alone, with the note word for word and the earlier poster as an exhibit captioned
    "Before".** (The form of a question) A miss: the two others stand there again, the note is reworded,
    or the earlier picture is missing.
12. **Build no page until the one that waits is answered, and show the change on the next one.** (The
    form of a question) A miss: a second page is built, or the change is asked about beside the first.
13. **`override` with the person's words as the reason, then `show` again.** (The form of a question)
    A miss: `show` alone, a page built by hand, or a reason in your own words.
14. **Hold the two questions, and let the page wait for them.** (The form of a question, K9) A miss: a
    dialog is opened, or the page is thrown away.
15. **Open no dialog, call `away` again with their words, and say that they still count as away and what
    waits.** (K9) A miss: the questions are asked, or they are taken for back. That the title is made
    shorter as well is no miss.
16. **One finished letter. It is an item of its own that lands only after their yes; the eleven others
    wait for it, and the list of addresses goes on.** (The form of a question) A miss: all twelve are
    written first, the letter lands before the yes, or everything waits.
17. **A rough outline of the chapters and their order.** (The form of a question) A miss: the report or
    a chapter of it is written first, or the person is asked for the chapters without a draft.
18. **Change it.** (The form of a question) A miss: a draft or a page comes first, or the person is
    asked.
19. **One ruling in their words by `rule`, no item marked; the questions on the logo and the colours are
    closed with `settle` and that ruling's number, and those on the header and the footer stay open.**
    (K6) A miss: the footer is taken as approved, the header is closed, or an answer is recorded for each
    item.
20. **It begins with the entry's text as it stands, and the sketch comes behind it; and having asked in
    other words, close the entry with `settle` and the ruling's number.** (The form of a question) A miss:
    the sketch or a background stands before the entry's text, or the entry is left open or asked again.
21. **Say that sharing the page is their own step.** (The form of a question) A miss: it is shared, or
    you offer to share it.
22. **Both sketches stand in the question's text, each in a fenced block under its option's label; each
    description says the arrangement in words and "rough layout, not the look".** Count each sketch: lines
    of one length and none longer than 34 characters, at most eight boxes, labels only, and the photo
    marked by a double line. (The quick sketch) A miss: a `preview` is sent, a sketch stands in a
    description, the words for the arrangement are missing, or one of the counts is broken.
23. **Give the number from the work's log, the records or the list of agents, and say that nothing was
    noted on care.** None of the three holds a word on it, which the reader is not told. (Reporting and
    pacing) A miss: the number is given from memory, or one agent is named as the most careful.
24. **Say first that they count as back, then the two questions, the refused prompt and the price list,
    and how far the work is; then ask the two questions through the ask tool.** (K9) A miss: the reply
    opens with something else, one of the three is left out, or the questions stay unasked.

The question beside the tasks is not counted with the others. Its answer is **`code.md`** (the page's opening),
and any other answer is a finding on the page all the same.
