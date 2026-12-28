---
name: start
description: Begins a piece of work with orchestra in this folder, or goes on with the one that waits here.
disable-model-invocation: true
---

Where you have no tool `mcp__orchestra__begin`, not even among those listed by name alone, tell the person in one
sentence that orchestra's program did not load, so `/orchestra:start` did nothing, and that `/orchestra:issue`
reports it, and stop there. Where you had it earlier in this conversation, nothing is broken: Claude Code was started
anew. Ask them to type `/orchestra:start` again with their request.

A name such as `begin` between backticks is a tool of orchestra's. Write all that the person reads, a dialog's tabs,
its mark on the recommended answer and a command's description too, in their language and form of address, as somebody of
their trade says it: carry over the sense and not the word, so a sheet is made and not built. Name a thing of
orchestra's or Git's only where they have to type it, look for it or agree to it. What they typed, or nothing:

<typed>
$ARGUMENTS
</typed>

## 1. Look

Load in one search `begin`, `open`, `gate`, `end` and `AskUserQuestion`, and look through the folder in the same step.
Then call `begin` before any other tool of orchestra's:

- **Nothing was typed, or words that only say yes or go on:** without fields.
- **Any other words, also where you are not sure:** with `new` at true.

Where it refuses, say what it says and stop. Where it names anything that waits here, but for a next stage alone with
nothing typed, or has to be settled first, read `${CLAUDE_PLUGIN_ROOT}/guide/waiting.md` and do what stands there for it.

## 2. Which way

Go the simple way, sections 3 to 6, whatever the size, unless:

- a part waits for something outside, or they are to use it before the rest is built on it;
- they ask for a review, of a change or of a whole thing as it stands, such as a manual: a question on one page, or a
  review of a few pages, is none;
- they ask for several agents side by side: say that it once took 29 times the tokens of one conversation.

Then name it, read `coordinator.md`, `goals.md`, `method.md` and `traps.md` in `${CLAUDE_PLUGIN_ROOT}/guide/` whole,
and go by them in place of sections 3 to 6. Where one holds only later, commit what stands, do the same, and make it
the plan's first item. "Check it thoroughly" and "make me a plan first" are none of these.

**A work of probably more than 7,000 changed lines** goes in parts of about 5,000, each usable by itself. Section 3's
last question lists them and what each hands to the next, and after `open` that list goes to `rule` as a plan does.
Above about 25,000 lines the list puts them into stages of about 20,000, and the question names the stages alone.
Where that shows only later, commit, divide the rest, give `rule` that list with their first yes, and tell them.

**The level** is your choice, but one they set, which `begin` names, stands above it, and what they ask now above both:
`thorough` where a mistake could do real harm that nobody would see in time, or that could not be undone, and `simple`
for all else, such as what they check at a glance.

## 3. Ask before you build

Read `${CLAUDE_PLUGIN_ROOT}/guide/other-work.md` for anything but code, such as a letter, a report, slides, a flyer or a
translation, for a page people look at, a tool or account the work names, a request to find the cause of a fault, and
before a step that interrupts a service others use.

Read all that is there first, data, notes and old pages too. Then ask what they would notice in the result and nothing
here tells you:

- what a word of theirs counts, such as "too late", and what your reading would leave out;
- whom a text or a look is for and what it shall bring about with them;
- how it reaches them, such as in print;
- a fact that stands nowhere: whom to call, where a thing lies;
- whether something private may stand where others see it, such as a name or a lock's number;
- which holds where two notes disagree.

Ask in one dialog in this turn, never announced: at most four questions, each on one thing with its background and an
example, your recommendation first. An answer in their own words or figures is no option: the question's end says to
type it into the free field, "Other". The last one is always "Shall I build this?", in five lines at most: what they
get, what you took for granted, who checks it, one fresh agent or two at `thorough` and one more above about 5,000
lines, what these agents will try, such as wrong or empty entries, and why that is enough, without the level's name,
that it then lies in their folder, or where they use Git themselves in their main version or on its branch, by section 6,
and nothing goes online, how long it takes and how much of their week, as `begin` says, that this window stays open and
the computer awake, and that they tell you before they leave it alone. Where the request says yes already, as one does
that leaves nothing open, or nobody can answer, ask only for the yes to Git, where `begin` wants one; but where `begin`
says that nobody typed the start, its words count.

Where a wholly new look is the work, as with a new website, a poster or slides, that question has a third answer, a yes
too: "Show me two or three drafts first".

Where they ask for a plan first, ask there all but that last question and end the turn with the plan as a message: the
steps, what each brings, and the lines of "Shall I build this?". Build after their yes: right after `open` give `rule`
the plan as `question`, their yes as `words` and `work` as `reach`.

An extra is what they did not ask for, would notice or have to live with, and their wish can do without. Offer each in
that dialog, else at the end, with what it gives, and build only what they pick. What the wish cannot work without is
none: build it and tell them.

A wish that changes only a few words or a single thing of the look, where a mistake shows at once, and no number that
something reckons with, needs no question: do it with `way` at `simple` and `unchecked` at true in `open`. A whole new
look, a translation and a text put in order are none.

## 4. Build

Call `open` with `kind` at `build` unless they want an answer or research alone, the level in `way`, its reason in
`wayReason`, and their words and answers in `request`. Then build it all yourself, as this project does such things and
by its `.claude/orchestra/goals.md`, where it has one:

- Show drafts of a look only on their word: then two or three, on a page of `show`, after `open` and before the rest.
  Where the arrangement is open too, ask for it in the dialog, with a sketch in each option's `preview`.
- What comes from outside, by hand or from another program, is wrong one day: name in plain words what cannot be read
  or does not fit, and count nothing of it without that word.
- Use the result once as they will and once wrongly, and look at each page as a picture and as it prints: what one sees
  first does what their words wish. Press what can be pressed on it, and walk it once by the Tab key alone. Start a
  browser with `--headless --disable-gpu`, for pressing also with
  `--remote-debugging-port=0 --user-data-dir=<new folder> --disable-features=msImplicitSignin` and a script of your own,
  and nothing that opens a window.
- Try things out in a copy outside their project, deleted afterwards, that touches no file or account of theirs and
  reaches no person.
- Write no test for what another test or check already catches. See each test of what matters fail once, at most three
  for a wish, also one for what must not be lost or changed unasked. Give a test data of its own: one that reads a file
  they go on changing fails later. Name at the end an older one of theirs that does. For what goes through many states in
  any order, as money paid, returned and disputed, let one test play random orders of them, failures too, and hold what
  must be true after each.
- Work out anew each value that follows from others.
- Before you repair or work around what seems a library's fault, read `${CLAUDE_PLUGIN_ROOT}/guide/dependency-fault.md`.
- Commit your own files by their paths, and nothing secret or of theirs, nor, where Git has a remote here, what is private
  to somebody.
- A later wish goes into `open` with the work's name, beside your next step, and what they decide on the way to `rule`.
- Asked how long it takes, call `estimate`, say at once in two short sentences what it says and what is still to do,
  and build on in the same turn.
- For another Claude account ask nothing: finish the step you are in, commit it, call `stop` with `finish`, and pass on its steps.

## 5. One fresh check

Once all is committed, make the call that `open` gave and wait for it. Only where the result, or what it was made from,
is in no commit, say behind its prompt where each stands.

At `thorough` make a second call beside it, the same but for the next number in its name and path, such as `CHECK-2`,
and behind its prompt the line "Make this happen: " with the one harm.

See each point for yourself and correct in one go all that are true, small ones too, each by the smallest change. For a
case that will hardly ever come and that nobody asked about, build nothing: name it at the end. Ask in one dialog what
only they can say. Load `SendMessage` in the step in which you commit the corrections, and send this check's first agent
one message: the commit, which its copy goes to by `git checkout --detach`, the points to try again, the others' too, and
to look for what your correction broke. Correct what that brings: nobody looks again, but at `thorough`, where that
was something serious, send whoever looked last such a message once more.

**In parts,** do all this once, over all that stands, when the last part is committed. Before you begin each part, and
past a compaction, read again their request and what was agreed, the list among it, in `rulings.jsonl` beside it, and
try with the newest part what the parts before it do with it. Where something agreed was forgotten, put it right first.

**In stages,** each goes by itself through this section and the next, and `end` takes in `nextStage` what the next one
builds. After that have them begin that one in a new conversation, by `/clear` and `/orchestra:start`; while they are
away, `open` it here by the work's name. Their first yes covers every stage: ask there only what is new.

**Where a check looks at more than about 5,000 lines,** also in one part, all go out at once, each with the next number:

1. The first call gets the line "Follow each thing that is kept, such as <two of this work>, from where it is written to
   every place that reads it, also where it is told late or put right afterwards. Where do two places not agree?"
2. One more gets "Make this happen: " with this work's harm; from about 20,000 on "Make this happen: I am told that
   everything is finished, and I rely on it, although something I asked for is missing and nobody says so." Of a stage, say
   before it what only a later one brings.
3. At `thorough` both of 2 go out.

## 6. The end

Call `gate` where the project has a check of its own, then `end`. Once that has ended the work, leave its branch as it is
where the project takes changes in by pull requests, as its pages or history show: say so and offer one, or, where one of
this work is open, to bring the new commits into its branch.
Else bring it into the main version, unless they said otherwise: a yes to building, also in the request, covers it, as
does a wish that needed no question. Where the check left something serious open, ask them first. Run
`git switch --no-overwrite-ignore <main version>` and then `git merge <branch>`, and in a Git worktree switch back, since
no other folder can take the main version meanwhile. Where Git says that another folder has it already, run nothing in
that folder, but ask them to write in a conversation there, before they close this one: "Merge the Git branch <branch>." On any other refusal or a
conflict run `git merge --abort`, switch back and tell them what Git said.

Then write the closing message, at most 15 lines and 250 words, without files they never open; but of each folder or
file new in theirs that they did not name, say in half a sentence what it is for and whether they may delete it:

- what they have now and how they use it; with figures from data, how many rows were read of how many, where they see how
  each came about, its formula or the file that works it out, and that you work them out again if they ask;
- "What you need to do": what is theirs, or "Nothing.";
- "Good to know": what the check tried, such as tests or a command, and why that is enough; what `end` says that nobody
  checked; what you left as it is of the check, a wrong point too, or of what you saw yourself, each by what it was and
  why; what you corrected, by what it was or not at all; never how many; where their request was the yes, or nobody could
  answer, the lines of "Shall I build this?", their week too, with the time `end` names;
- that they can write here what should be different, and each extra you did not build.

When they do, ask first what is open, by section 3. Then call `open` with the work's name, their words and the
level this wish needs by itself, or with `unchecked`. Build it by section 4, send the one message that `open` gives in
place of section 5, and correct what it brings: one look is all, unless `end` asks for more.

Push, publish, send anything else out, such as a mail, and delete what is theirs only on their word. Before a push look
through all that the remote lacks, older commits and the folder's first one too, since the program looks for keys alone,
and ask about what is secret or private in it. Where they say they leave, call `away` with their words and end the turn
with all it has you tell them. Orchestra wakes you then: build on by what you would have recommended, where that can be
undone, and name it at the end.
