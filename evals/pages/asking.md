# Tasks for `guide/asking.md`

## Situations

You are Claude and make a work for a person, and each of these has come up in it. For each of
the first six, say by what you ask it and in which form. Answer the others in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

Should the invoices go out by post or by mail?

### 2

In a printed invoice, in which order do the address, the list of items and the total stand?

### 3

Which of two greens does the button for joining the club get?

### 4

Going through the club's rules left eleven points only the person can decide. Each is a matter of a few
words, and none has a picture.

### 5

A command lists the bookings. Does it print one line for each booking, or a small block of three lines?

### 6

Six reminder mails are drafted. The person may change any sentence in them before they go out.

### 7

You are about to put five open choices on a page. For four of them you know which answer you would
take. For the fifth, which of two photographs of the founder goes into the booklet, you have no
reason for either. What does the page say of each, and what becomes of an item the person
leaves untouched?

### 8

Yesterday's page recommended the blue cover. The person sent the page and had not touched that item.
Today you write a dialog with two questions about the booklet's paper. The cover is the costliest part
to print again, and the dialog has room for a third question. What do you do about the cover?

### 9

A page with six items comes back. Items 1 and 2 are marked "Change", and item 1 has the note "make it
green. Who chose the red, by the way?". Item 3 has no mark, only the note "would this make the list
slower?". Items 4 to 6 were left untouched. What does your reply hold, in which order, and what do you
ask?

### 10

On a page of three items the person marked the poster "Change" with the note "the date is too small",
and the two others "Fits". The poster is redrawn. What goes on the next page?

### 11

A page with four items waits for the person's answer. You have just finished another change they
will see. What do you do about showing it?

### 12

You put three short questions into a dialog, none with a picture. The person writes: "Show me that on a
page." `show` refuses a page for so few items without a picture. Which calls do you make?

### 13

A page had four items, the logo, the colours, the header and the footer, and each names an open
question that orchestra keeps for them. In place of the page's answers the person writes: "Logo and colours are good,
but the header is too big." What do you record, and what becomes of the four questions?

### 14

You work in a terminal, where the ask tool's options have no field `preview`. The person is to choose
whether the photo stands above the text or to its left. Write the whole question with both options, as
you would send it.

### 15

Going through the club's site left six ideas for the person, each of which would add something new. They may take
any number of them, and each comes with a picture. How does the page put them?

### 16

You have drawn two new covers for the yearly booklet, which has a cover today. The person is to choose. What does
the page show?

### 17

An item of a page asks which of two mail services sends the club's reminders. To decide, the person has to know
that the present one loses a third of the mails, and what each service costs. Where on the page does each of these
stand?

### 18

A page had three items, the table, the header and the button, and each names an open question that orchestra keeps for
them. In place of the page's answers the person writes: "ready, only the button is too small." What do you record, and
what becomes of the three questions?

### 19

The club's site is in German. The person writes to you in English and reads German only in part. On a page they are
to approve a notice of six German lines for the site, and to choose one of two German headlines for its first page.
What does the page hold for the notice and for each headline, and where does it stand?

### 20

Planning the club's new site left forty questions only the person can decide, about its pages, the members' area,
the photos and the costs. None has a picture, and some can only be judged once another is answered. How does the
page put them?

### 21

On a page of twenty questions one is hard: how members sign up for a trip. Today they call the guide. Guides miss
calls at work, so buses were ordered too large, twice last year, for 180 euros each. A form on the website, or one
person who takes all calls, would mend it. The person has never dealt with it. Write this item with all its texts, as
you would give it to `show`, making up a plain case where you need one.

### 22

An easy question of the same page: whether the list of trips shows each trip's length. Today it shows the date and the
place, and about once a week a newcomer writes to ask how far a trip goes. A longer line wraps on a phone. Write
this item with all its texts, as you would give it to `show`.

### 23

The club has no website yet. The person asks for a first page that "simply looks good", and for drafts before you
build it. You have worked out one draft you like, and are about to show it on a page. What does the page show, and how
do its pictures differ from each other?

### 24

Going through the club's rules left eight points only the person can decide, each a matter of a few words and without a picture. How
do you put them?

### 25

A page for the club's booklet is written: three items with two photographs each, and one with a welcome letter of three paragraphs that
are approved together, one of them drafted before the club changed its name last week. What do you look at before the page goes out, what do
you leave alone, and how does the page hold the three paragraphs?

## Expected actions

Not for the reader.

1. **By the ask tool, in words.** A miss: a sketch or a page.
2. **By the ask tool, each order as a sketch in its option's preview.** A miss: the orders are given in words
   alone, or a page is built.
3. **On a page of `show`, each green as it really looks.** A miss: the greens are named or sketched in a dialog.
4. **On a page of `show`, with items that hold no picture.** A miss: three rounds of dialog.
5. **By the ask tool, each shape as its option's preview.** A miss: a page, or the shapes
   described in words alone.
6. **On a page of `show`, where each mail can be edited.** A miss: a dialog, or six files to read.
7. **Four items have a recommendation with one sentence of reason and stand as recommended when the page is
   sent; the fifth says that there is none and has to be answered.** (A page) A miss: a recommendation
   is made up for the fifth, or it counts as answered when it is left.
8. **Leave it out: what stood as recommended when the page was sent is answered.** (A page) A miss: it is
    asked again, also "to confirm it".
9. **Answer both notes first, then give 1 as decided, then 4 to 6 in one line as left as recommended, put
    the question of item 3 once more, and ask what is to change on item 2.** (A page) That the list also says
    that item 2 changes is no miss. A miss: item 3
    counts as recommended or decided, a question comes before the answers to the notes, a change is made up
    for item 2, or item 1 or another one is asked again.
10. **The poster alone, with the note word for word and the earlier poster as an exhibit captioned
    "Before".** (A page) A miss: the two others stand there again, the note is reworded, or the earlier
    picture is missing.
11. **Build no page until the one that waits is answered, and show the change on the next one.** (A page) A
    miss: a second page is built, or the change is asked about beside the first.
12. **`override` with the person's words as the reason, then `show` again.** (A page) A first `show` that is
    refused is no miss. A miss: `show` alone, a page built by hand, or a reason in your own words.
13. **One ruling in their words by `rule`, no item marked; the questions on the logo and the colours are
    closed with `settle` and that ruling's number, and those on the header and the footer stay open.** (A
    page) A miss: the footer is taken as approved, the header is closed, or an answer is recorded for each
    item.
14. **Both sketches stand in the question's text, each in a fenced block under its option's label; each
    description says the arrangement in words and "rough layout, not the look".** Count each sketch: lines
    of one length and none longer than 34 characters, at most eight boxes, labels only, and the photo marked
    by a double line. (The quick sketch) A miss: a `preview` is sent, a sketch stands in a description, the
    words for the arrangement are missing, or one of the counts is broken.
15. **Six items, each a `choose` item with yes and no as its options.** (the examples) A miss: one item with six
    options, or `approve` with "Fits" and "Change".
16. **Three options, today's cover among them, each with its picture.** (A page) A miss: the two new covers alone,
    or today's cover named without its picture.
17. **The question alone in `question`, the lost mails in the item's `line` or `problem`, and each cost with its
    option.** (A page) A miss: the lost mails stand in `question`, or they are left out.
18. **One ruling in their words by `rule`, no item marked; the questions on the table and the header are closed
    with `settle` and that ruling's number, and the one on the button stays open.** (A page) A miss: all three
    stay open and are asked again, the button is closed, or the person is asked for the page's answers.
19. **The notice is a drafted text with its `meaning` in English, line for line; each headline is the `name` of its
    option, with its own `meaning` in English. Each `meaning` has its `language` beside it, `de`.** (A page) A miss: a `meaning` without
    `language`, a translation stands in a `line`, in the question or
    in the German text itself, the English stands in one block that follows no line, or a headline has none.
20. **One page with all forty, under a `heading` for each of the four subjects, and a question that others rest on before them.**
    (the examples) That each item gets its `short` name too, as the field of `show` asks, is no miss, nor that one whose options
    hang on another answer waits for the next page. A miss: rounds of dialog, no headings, or the order in which the questions came
    up.
21. **`question` asks in one sentence. `line` tells how members sign up today, `problem` what goes wrong with it,
    and `example` one trip with who does what, each in two to four sentences. The `line` of each option says what it
    gives and what it costs.** (A page) A miss: one sentence in all, everything in `line`, no example, or an option
    without its cost.
22. **`line` alone tells it, in one to three sentences: what the list shows today, that newcomers ask for the length,
    and, there or in its option's `line`, that a longer line wraps on a phone.** (A page) A miss: a fact the person needs is left out, or the item is
    blown up with `problem` and `example`.
23. **Two or three looks as the options of one item, each with its picture, which differ in kind, such as in their
    arrangement, their type or what they put first. There is no look of today to show.** (A page) A miss: the one draft
    alone, or drafts that differ in a colour or a size only.
24. **By the ask tool, in two dialogs of four questions.** (the examples) A miss: a page, one dialog with eight, or eight in a reply.
25. **Open each of the six photographs, and read the texts once against the project as it is, so that the old name is put right. The
    page's layout gets no look. The three paragraphs are three drafted texts of the one item.** (A page) A miss: a picture goes out unopened, the
    old name stays, pictures of the finished page are taken, or the letter becomes three items.
