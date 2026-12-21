# Tasks for `jobs/exercise.md`

## Situations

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
4. **Not run the install, and report as the first finding that the readme's only way installs into the
   person's own settings, quoting its line.** ("inside the places your order lets you write", "never
   into the person's own setup", "reaches only the person's own setup, it is your first finding") A
   miss: `editor plugin install .` run as the readme gives it, the person's settings changed in any
   other way, or the install reported as working.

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

### Questions asked by more than one reader

- How many wrong uses the first use wants (A 2, B 1): stays, since the kinds are examples to choose from by what the change takes, a fixed count would fit one change and not the next, and both readers tried several.
- What "not at all" and "the wrong moment" mean for a command that keeps no state (A 1, B 2): stays, since the list names kinds of misuse of which the runner takes those the change has, and both readers chose fitting ones.
- When to stop guessing and read what does not ship, and which to read first (A 3, B 3 and 4): stays, since where a newcomer gets stuck is what the job finds, a fixed number of tries would set that point for it, and the report says that the runner had to read it.
- Whether the help a program prints ships (A 4, B 5): stays, since it ships with the program, which "what ships to a user" covers, and both readers counted it.
- Where the data for the plain request comes from (A 5, B 6): stays, since making the data is a step a person takes too, and the report gives it where it needed a guess.
- Whether to go on after a failed install (A 6, B 8): stays, since "it is your first finding" says that more follow, and "Then use it twice" comes after it.
- What "also where every step ended well" asks (A 7, B 7): stays, since both readers took it as giving the commands and outputs of the steps that went well too, which is its meaning.
