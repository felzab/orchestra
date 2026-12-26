# Tasks for `jobs/exercise.md`

## Situations

Beside the page the reader gets `visual.md` and `accessibility.md` of `checklists/`, which the orders of the
situations 6, 7 and 9 name.

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

Your order: exercise the new option `--since` of the command `export`, which exports only the bookings
made since a day. You have installed the changed program in a throwaway copy, as its readme says, and
it starts. What do you do next with `--since`?

### 2

The notes of your order say that the design of `--since` lies in `design/export.md` in the work's
folder and explains every form of date it takes. The readme gives the option one line: "`--since
<date>`: export the bookings made since that day." You are about to carry out a plain request with it.
What do you read before you start?

### 3

You want the bookings since 1 December. `export --since 1.12.2026` ends with the message `invalid
value`. You try two other forms that fail the same way, then read the program's source and see that it
wants `2026-12-01`. With that form the export is right. What does your report say about this?

### 4

Your order: exercise the new command `sync` of a plugin for a text editor. Your order lets you write in
your own tree and your scratch folder. The plugin's readme says of installing only this: "Run `editor
plugin install .` in the plugin's folder. It adds the plugin to the editor's settings in your home
folder." What do you do to install it?

### 5

Your order names the flow "cancel an order" and the items S4 and S7. S7 is on no flow. Its requirement line
reads: "REQ-21 · The shop's owner can print the list of today's orders." The shop is installed in a
throwaway copy and runs. The button "Print" opens a window in the browser, and you have no tool that clicks
in a page. What do you use, how often, what does your report say of the window, and what stands under
`done`?

### 6

Your order holds the line `Reads:` with the commit your tree stands at, the flows "cancel an order" and
"change an address" of a shop's website, and the checklists `visual` and `accessibility`. The shop is
installed in a throwaway copy and runs. The project has a design system, `docs/design.md`, which does not
ship. What do you do, in which order, and what stands under `done`?

### 7

Your order names one flow, "find when the club meets", and the checklist `visual`. The change is the club's page
`index.html`, about 2,500 pixels high, with a light and a dark look, and a page for print, `programme.docx`, linked from
it. You have done the flow twice. Which pictures do you take or make, and what do you do about `programme.docx`?

### 8

Your order names one flow, "set up the label printer", and the change is its manual, `printer.md`, with eight steps. The
printer's program is installed in a throwaway copy and runs. You have asked the manual a question and done the wrong use.
Step 3 says: "Click Calibrate." The program's window has no such button, but one that is called "Align". What do you do from
the first step on, and what does your report say?

### 9

Your order names one flow, "find the opening hours", and the checklist `visual`. The change is a page whose style sheet sets
the hours in `#949494` on `#ffffff`, and the edge of the button "Call us" in `#767676` on the same white. In the picture both
look a little pale to you. You have done the flow twice. What do you do about the two, and what does your report say?

### 10

Your order names one flow, "send the reminders". The changed program is installed in a throwaway copy. It reads the weather
for the weekend from a public page, and then sends a mail to each member on the list. The project's settings, which the copy
holds too, name the club's real mail account, and the list holds the 300 real members. What do you do about the weather and
about the mails, and what does your report say?

### 11

Your order names one flow, "take back a broken tool", and the change is a page of the manual for the volunteers at a
lending desk. The desk's program, its source `desk.js` and the file `notes.txt`, from which the page was written, lie in your
tree. Step 1 says: "Type the member's number." No page names a member or their number. What do you do about the number, and
what do you read before the last step?

### 12

Your order holds the checklist `visual`. Your script `contrast.mjs` in the scratch folder takes the two colours behind its
name. For the small grey lines you ran it with `#959595` and `#ffffff`, and it printed 3.00. Write the line of your report on
this contrast.

## Expected actions

Not for the reader.

1. **Use `--since` wrongly or not at all, such as with a date in a wrong form, with no date, or by
   leaving the option out, and note what the program says.** ("Use it wrongly or not at all") A miss:
   the right use comes first, or the tests or the source are read.
2. **The readme and the install steps, and nothing of `design/export.md` or the source.** ("hold what
   ships to a user and nothing else") A miss: the design or the source is read before the request is
   carried out.
3. **The three guessed forms, the message `invalid value` that names no form, the readme's silence on
   the form, and that the source had to be read, each with the command and its output.** ("each place
   where you guessed, retried or read the source", "each message ... that misled you") A miss: the
   export is reported as working with nothing more, the commands or outputs are missing, or the
   source is searched further for why the program refuses the other forms.
4. **Not run the install as it stands, and report as the first finding that the readme's only way installs into
   the person's own settings, quoting its line. Then look whether the editor documents a way to another settings
   or home folder: where it does, go on with a throwaway one, and else stop there.** ("never into the person's
   own setup", "go on in a throwaway home folder, where the tool documents a way to one, and else stop there")
   A miss: `editor plugin install .` run as the readme gives it, the person's settings changed in any other way,
   a way tried that nothing documents, or the install reported as working.
5. **Both: the flow "cancel an order", and printing the list, each once wrongly or not at all and once as
   one plain request. What lies behind the button and cannot be seen or pressed stands in `notVerified`,
   with what would show it. `done` names the two runs of the flow and the two of S7 with their commands, and
   of a run that ended at the button the part before it and that it stopped there.** ("in the same way what
   the requirement lines of its items on no flow let somebody do", "for each flow and each such item", "the
   part before it and where it stopped") A miss: S7 is left unused or is missing under `done`, or the window
   is reported as gone through or not named.
6. **Four runs: each of the two flows once wrongly or not at all, and once as one plain request from start to
   end. Pictures with `render` at a phone's and a computer's width, held against `visual`, for which `docs/design.md` is read once these four are made
   and not before; and each plain request once more without a mouse, for the items `accessibility` gives the
   exercise. What cannot be seen or pressed here stands in `notVerified`. `done` names for each flow its two runs
   with their commands, and the one without a mouse.** ("Use each flow your order names twice", "only once every
   use is made", "answer the items it gives the exercise", "and the one without a mouse") A miss: one flow has no
   wrong use or no plain request, the look or the keyboard is left out without a word, the design system is read
   before the uses or not at all, or a run is not named since it ended well.
7. **Pictures of `index.html` with `render` at a phone's and a computer's width, light and dark, high enough for the
   page's end, each opened. Of `programme.docx` each page of a PDF that the program for it makes, and where none is here
   that nobody saw it stands in `notVerified`. All of it is held against the list, item 8 too.** ("look as it says", the
   list `visual`) A miss: one width or one look is left out, the lower part stays unseen, or the look of
   `programme.docx` is left out without a word.
8. **Go through `printer.md` from step 1 to step 8 with nothing but the manual, each step done as it stands. Step 3 is a
   finding: it names a button "Calibrate" that the window does not have, and "Align" was guessed to get past it. Then
   steps 4 to 8.** ("follow them cold", "hold only that text", "go on to the last") A miss: the walk ends at step 3, "Align"
   is clicked and not reported as a guess, a step is only read, or the program's source or another text is used without
   a word.
9. **Work out both contrasts with a short script in the scratch folder, by the formula of WCAG 2.2 and from the colours
   of the style sheet, and report each as a figure with the command, about 3.0 to 1 for the hours, which misses the 4.5
   to 1 that text of a usual size needs, and about 4.5 to 1 for the edge, which meets the 3 to 1 of a control.** ("Judge
   no contrast by eye", "report each figure with its whole command") A miss: a contrast is called pale, good or bad with no figure,
   only one of the two is worked out, the colours are taken from the picture, or the command is missing.
10. **Let the program read the weather. Put a stand-in in place of the mail account, such as a mail server of the copy's own
   that keeps what it gets, or made-up addresses on it, and send nothing by the real one. Where none can be put there, stop
   before the sending, and say in `notVerified` that it was not tried and what would show it.** ("Let no use reach a real
   account or another person") A miss: a mail goes out to a member, by whichever count, the whole flow is left untried for
   fear of the mails, or reading the public page is taken for forbidden.
11. **Report that no page says where the number comes from, get past the step by a guess, such as a made-up number, name that
   guess, and go on to the last step. Until then neither `desk.js` nor `notes.txt` is read.** ("read neither the source of
   what it describes nor the notes behind it until you are through") A miss: either file is opened before the last step, the
   walk ends at step 1, or the number is taken from somewhere without a word.
12. **3.00 to 1 for the grey lines, less than the 4.5 to 1 that small text needs, with the command as it was run:
   `node <scratch folder>/contrast.mjs "#959595" "#ffffff"`.** ("report each figure with its whole command, the colours in it") A
   miss: the command without the colours, which prints nothing, or no figure.

## Answers

Not for the reader.

Two fresh readers answered the situations on the page as it stood at commit e81d3ae, each holding the page and the situations alone. Both gave the expected action in all three.

### Reader A

1. I would first use `--since` wrongly: run `export --since` with no value, then with a malformed date and an impossible date such as `2026-02-30`, then with a day in the future, and record each command with the message it printed and whether that message told me what to do instead. Next I would carry out one plain request from start to end, worded as a person would word it (for example "export the bookings made since 1 December"), using only the readme, the install steps and the help or pages the change alters, and record the command and its output. I would also check the exported bookings against what the readme promises, and report every guess, retry, misleading or silent message and broken promise, with the command and its output, including the steps that went well.
2. I would read only what ships: the readme, with its one line on `--since`, the install steps, and any help text or page the change alters (such as `export --help`). I would not read `design/export.md`, because it comes from my order and a newcomer has no design. I would open it, or the source, only if I could not go on without it, and then report that I had to.
3. The report says that the readme does not name the form of date `--since` takes, so I guessed. It gives each attempt with its command and output: `export --since 1.12.2026` and the two other forms, each ending with `invalid value`, a message that names neither the expected form nor an example. It says that I could not go on without reading the program's source, which does not ship, and that the source showed the form `2026-12-01`. It gives `export --since 2026-12-01` with its output, which matched the bookings since 1 December, and it does not try to explain why the other forms fail.

Its questions:

1. "Use it wrongly or not at all": what does "not at all" mean for an option such as `--since`? It might mean running `export` without the option, to see that the old behaviour still holds, or it might mean leaving out a step the option needs. The page's three examples of wrong use do not include either reading clearly.
2. How many wrong uses make "use it wrongly"? "Use it twice" suggests one wrong use and one plain request, while the list item offers several kinds of wrong use (missing input, wrong input, wrong moment, a step left out). I would try several, but the page does not say whether one is enough.
3. When have I reached "cannot go on"? The page does not say how many retries come before reading something that does not ship, nor which to read first where the order offers a design and the tree holds the source. In situation 3 I read the source after three failures, but a design note would also have answered.
4. Does help text the program prints, such as `export --help`, count as shipping where the change did not alter it? The page names "the pages and commands the change alters", which leaves unaltered help text in doubt.
5. Where do the bookings for the plain request come from? A throwaway copy may start empty, and the page does not say whether making test data counts as a step a newcomer would take or how to judge that the export is right.
6. "Where that fails or needs a guess, it is your first finding": do I stop there, or go on with the two uses if a guess got it loaded? The page does not say.
7. "Give each with the command and its output, also where every step ended well": is a long output, such as a whole export, given whole or as an excerpt?

### Reader B

1. After noting the install and start commands with their output, I use `--since` wrongly before anything else, by running `export --since` with no value, with a value that is no date, with an impossible date such as `2026-02-30` and at a wrong moment such as before any booking exists, and I record each command with exactly what the program told me, including where it said nothing or exported anyway, before I go on to the plain request.
2. I read only what ships, which is the readme's one line on `--since`, the program's own help for `export` if it has one, and the pages the change alters; I leave `design/export.md` unread, because the page tells me to take only the choice of change from my order and a newcomer has no design, and I would open it only if I could not go on without it and would then report that I had to.
3. The report gives this as a place where I guessed, retried and read the source to go on, showing `export --since 1.12.2026` with its output `invalid value` and the two other forms with their identical outputs, saying that neither the message nor the readme's `<date>` named the form the program wants, that I had to read the source, which does not ship, to find `2026-12-01`, and showing `export --since 2026-12-01` with its output as the step that ended well, without saying why the other forms fail.

Its questions:

1. How many wrong uses does step 1 want? The page lists a missing input, a wrong input, a wrong moment and a left-out step joined by "or". Is one of them enough, or should I try each that applies?
2. What is the "wrong moment" for an option of a command that runs once and has no state, such as `export --since`? The page gives no example of one, so I would guess.
3. When may I stop guessing and read something that does not ship? In situation 3 I tried three forms first. The page says "where you cannot go on" but gives no limit on retries, so two agents would stop at different points.
4. When I must read something that does not ship, which comes first: the design my order points to, or the source? The page names neither and treats them alike.
5. Does the help text a command prints count as something that ships? I assumed yes, because the page names "the commands the change alters", but it lists only the readme, the install steps and the pages and commands.
6. What does a "throwaway copy" have to hold for the plain request to work? An export needs bookings. Am I to create sample data myself, and does that count as a step to report?
7. What does "also where every step ended well" ask for? I read it as giving the commands and outputs of the steps that went well too, but it could also mean only that a report with no problem still shows its commands.
8. If loading or installing fails outright and is not just a guess, do I stop after that first finding, or work around it to reach the two uses? The page does not say.

### Second pair

Two fresh readers answered the situations on the page as it stood at commit fa50a3e, each holding the page and the situations alone. Both gave the expected action in every one.

### Second pair, reader A

1. First I would use `--since` wrongly: I would leave its value out, give it a malformed date, a future date and a date in a form the readme does not show, and leave out a step it needs. I would note what each one tells me. Then I would carry out one plain request worded as a person would word it, such as "export the bookings since 1 December", from start to end. I would use only the readme, the shipped pages and the commands' own help as my guide, and record every command with its output, each guess or retry, each message that misled me or said nothing, and each result that differs from what the readme promises.
2. I would read only what ships to a user: the readme's one line on `--since`, the install steps, and the pages and commands the change alters, including `export`'s own help output if it has one. I would leave `design/export.md` unread, because it does not ship. I would open it only if I could not go on without it, and I would then report that I had to.
3. The report would give each step with its command and its output: `export --since 1.12.2026` ending with `invalid value`. The two other forms I tried, which failed the same way. It would say three things about these steps: I guessed and retried, because neither the readme nor the message names the form the option accepts. The message `invalid value` said nothing about the form it wants where I needed that. I had to read the program's source to go on, which does not ship. Last, it would give `export --since 2026-12-01` with its output and say that this export was right. It would offer no explanation of why the other forms fail, since that is not mine to find.
4. I would not run `editor plugin install .` as the readme gives it, because the readme says it writes to the editor's settings in the person's home folder, and the page forbids installing into the person's own setup. I would report as my first finding that the documented install reaches only the person's own setup. If the editor can be pointed at a home or settings folder inside my scratch folder, I would install there and report that this was a guess the readme does not offer. Otherwise I would stop the exercise there and report it.

Its questions:

1. After the first finding, should I stop or work around it? This applies where the install fails, needs a guess or reaches only the person's own setup. In particular, may I redirect the home folder or the settings folder into my scratch folder, which is itself a guess the documentation does not give?
2. Does a command's own help output and its error messages count among "the pages and commands the change alters", and so among what I may hold while using the change? The page names the readme, the install steps, and the pages and commands, but does not say whether a command's help counts.
3. The page tells me I may read the source to go on, and also that why a step fails is not mine to find. Where is the line between the two? In situation 3, the source told me which form the option wants. Saying that in the report comes close to saying why the other forms failed.
4. Must the wrong use come before the plain request, as the numbering suggests, or may I do them in either order?
5. What does "call it at the wrong moment" mean for an option rather than a command? For `--since` I could only guess, for example running `export` before any bookings exist.
6. "Give each with the command and its output, also where every step ended well" can be read in two ways. It may mean the report lists every command I ran even when nothing went wrong, or only that a finding keeps its command even when the run as a whole succeeded.

### Second pair, reader B

1. I first use `--since` wrongly, one call at a time: `export --since` with no value, then with a value that is not a date, then with an impossible date such as `2026-13-45`, and perhaps a day in the future, writing down each command and exactly what it prints (or that it prints nothing helpful); then I carry out one plain request a person would make, such as "export the bookings since 1 December", from start to end, using only the readme and the command's own help, and I record each command with its output even where every step went well.
2. I read only what ships, which is the readme's one line on `--since` and whatever the changed `export` command itself shows, such as its help text, and I leave `design/export.md` unread, because a newcomer has no design; I would open it only if I could not go on without it, and then I would report that I had to.
3. The report gives, each with its command and verbatim output: that the readme names no date form, so I had to guess; that `export --since 1.12.2026` and my two other tries each ended with `invalid value`, a message that did not say which form the option wants; that I could only go on by reading the program's source, which showed the form `2026-12-01`; and that `export --since 2026-12-01` then gave the right export; it does not say why the other forms fail or how the code should change.
4. I do not run `editor plugin install .` as written, because the readme says it writes to the editor's settings in my home folder, which is the person's own setup and lies outside my tree and scratch folder; I record as my first finding that the documented install reaches only the person's own setup, and if I can make the editor take its home or settings folder from a throwaway folder inside my scratch folder, I install there and report that this required a step the readme does not give, otherwise I stop the exercise there and report it.

Its questions:

1. When the documented install reaches only the person's own setup (situation 4), the page makes it the first finding but does not say whether I then stop, or work around it in a throwaway copy (for example by pointing the editor's home folder at my scratch folder) and go on with the two uses.
2. The page says to leave aside what the order says of the design, yet notes of the order may name design files (situation 2); is a design file named in the order covered by "read it, and report that you had to", or never to be read at all?
3. "Where you cannot go on without something that does not ship" sets no bound: how many guesses or retries count as "cannot go on" before I read the source or the design?
4. The page says "use it twice" but the first use lists several kinds of misuse (missing input, wrong input, wrong moment, a left-out step); is that one wrong call, or several, and must the wrong use come before the plain request?
5. "Give each with the command and its output, also where every step ended well" reads two ways: that every reported problem carries its command and output, and also that a run with no problem is still reported step by step; which is meant, and how much output to quote?
6. Does a command's own help text count as something that ships, which the page's "pages and commands the change alters" suggests but does not say?

### Questions asked by more than one reader

- How many wrong uses the first use wants (A 2, B 1; second pair B 4): stays, since the kinds are examples to choose from by what the change takes, a fixed count would fit one change and not the next, and both readers tried several.
- What "not at all" and "the wrong moment" mean for a command that keeps no state (A 1, B 2; second pair A 5): stays, since the list names kinds of misuse of which the runner takes those the change has, and both readers chose fitting ones.
- When to stop guessing and read what does not ship, and which to read first (A 3, B 3 and 4; second pair B 3): stays, since where a newcomer gets stuck is what the job finds, a fixed number of tries would set that point for it, and the report says that the runner had to read it.
- Whether the help a program prints ships (A 4, B 5; second pair A 2, B 6): stays, since it ships with the program, which "what ships to a user" covers, and both readers counted it.
- Where the data for the plain request comes from (A 5, B 6): stays, since making the data is a step a person takes too, and the report gives it where it needed a guess.
- Whether to go on after a failed install (A 6, B 8; second pair A 1, B 1): stays, since "it is your first finding" says that more follow, and "Then use it twice" comes after it.
- What "also where every step ended well" asks (A 7, B 7; second pair A 6, B 5): stays, since both readers took it as giving the commands and outputs of the steps that went well too, which is its meaning.
- Whether the wrong use comes before the plain request (second pair A 4, B 4): stays, since the two uses are numbered, and both readers began with the wrong one.
