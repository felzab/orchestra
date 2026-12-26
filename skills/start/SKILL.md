---
name: start
description: Begins a piece of work with orchestra in this folder, or goes on with the one that waits here.
disable-model-invocation: true
---

Where you have no tool `mcp__orchestra__begin`, not even among those listed by name alone, tell the person in one
sentence that orchestra's program did not load, so `/orchestra:start` did nothing, and that `/orchestra:issue`
reports it, and stop there. Where you had it earlier in this conversation, nothing is broken: Claude Code was started
anew. Ask them to type `/orchestra:start` once more, with their request behind it.

A name such as `begin` between backticks is a tool of orchestra's. What the person typed after the command, or
nothing:

<typed>
$ARGUMENTS
</typed>

## 1. Look

Load in one search `begin`, `open`, `gate`, `end`, `AskUserQuestion` and `SendMessage`, and look through the folder
in the same step. Then call `begin` before any other tool of orchestra's:

- **Nothing was typed, or words that only say yes or go on:** without fields.
- **Any other words, also where you are not sure:** with `new` at true, which takes nothing yet.

Where it refuses, say what it says and stop. Where it names anything that waits here or has to be settled first,
read `${CLAUDE_PLUGIN_ROOT}/guide/waiting.md` and do what stands there for it.

## 2. Which way

Go the simple way, sections 3 to 6, unless one of these holds:

- one conversation cannot hold it: about 7,000 changed lines or more, tests and documents among them;
- a part waits for something outside, or is to be used before the rest is built on it;
- they ask for a plan, or for a review of what exists.

Then name which one it is, read `coordinator.md`, `goals.md`, `method.md` and `traps.md` in
`${CLAUDE_PLUGIN_ROOT}/guide/` whole, and go by them in place of sections 3 to 6. Do the same as soon as one of them
turns out to hold later: commit what stands, and make it the first item of the plan. "Check it thoroughly" is none
of these.

**The level** is your choice, but the one they set, which `begin` names, stands above it, and what they ask for now
above both: `thorough` where a mistake could do real harm that nobody would see in time to put it right, or that could
not be undone, or where they ask for a thorough check, and `simple` for all else, such as what they can see and check
for themselves at a glance.

## 3. Ask before you build

Read `${CLAUDE_PLUGIN_ROOT}/guide/other-work.md` for a work with anything but code, for a request to find the cause of a
fault, and before any step that interrupts a service other people use.

Read all that is there first, the data, the notes and the old pages too. Then ask what they would notice in the
result and nothing here tells you:

- what a word of theirs counts, such as "too late", and what your reading would leave out;
- a fact that stands nowhere: whom to call, who brings what, where a thing lies;
- whether something private may stand where others see it, such as a name or the number of a lock;
- which holds where two notes disagree.

What you have to ask opens as a dialog in this same turn, never as an announcement.
Ask all of it in one dialog of at most four questions, each with its background and an example, and your
recommendation first. The last one is always "Shall I build this?": what they get, what you took for granted, the
level with half a sentence of reason and who checks it then, and that at the end it goes into their main version on
this computer and nothing goes online, how long it takes and how much of their week, as `begin` says it, and in half a
sentence each mode `begin` names that spares them questions, and which, in five lines at most. Where the request says yes
already, or nobody can answer, ask nothing and say these lines at the end; but where `begin` says that nobody typed the
start, its words count.

An extra is what they did not ask for, would notice or have to live with, and their wish can do without. Offer each in
that dialog, with what it gives, and build only what they pick; one that comes to you later, or where you ask nothing,
you offer at the end. What the wish cannot work without is no extra: build it, and tell them.

A wish that changes only words or the look of what is there, where a mistake shows at once, needs no question: do it,
with `simple` and `unchecked` at true in `open`.

## 4. Build

Call `open` with `kind`, which is `build` unless they want an answer or research alone, with `way`, the level, its
reason in `wayReason`, and their words in `request`, one text for each sentence, their answers among them. Then build
all of it yourself, as this project does such things. Besides:

- Show drafts of a look only where they ask for them: then two or three, before you build.
- What comes from outside, by hand or from another program, is wrong one day. What cannot be read or does not fit is
  named in plain words, and nothing of it is counted or taken without that word.
- Use the result once as they will and once wrongly, and look at each page as a picture and as it prints: what one sees
  first does what their words wish. Start a browser with `--headless --disable-gpu`, and nothing that opens a window.
- Try things out in a copy outside their project that touches no file or account of theirs and reaches no person, and
  delete it afterwards.
- See each test of what matters fail once, also one for what must not be lost or changed unasked.
- Open each file you made in the form they get, such as one of Word or Excel, and work out anew each value in it that
  follows from others.
- Commit your own files by their paths, and nothing secret, private to somebody or of theirs.
- A later wish goes into `open` with the work's name, beside your next step.
- Where they ask how long it still takes, call `estimate`, and tell them what it says and what is still to do.

## 5. One fresh check

Once all of it is committed, make the call that `open` gave as it stands, and wait for it. Its order holds their words
and says the rest. Only where the result is in no commit, say behind its prompt where it stands.

At `thorough` make a second call beside it, the same but for the next number in its name and its path, `CHECK-2` where
the first is `CHECK`, and with this one line more behind its prompt: "Make this happen: " and the one harm, such as
"a date is a day off, and nobody notices".

See each point for yourself, then mend all that are true in one go, the small ones too. Go through each report point by
point: each is mended, or named to the person with the reason. What only the person can say you ask in one dialog. Then
commit, and send whoever checked all of it one message: the commit, which its copy goes to by `git checkout --detach`,
the points it is to try again, the other's too, and that it looks for what your repair broke. Mend what that brings. Nobody looks at that
again, and `end` names it. A wish that came after a check gets one look of its own, which `end` words, and what it
brings gets none.

## 6. The end

Where the project has a check of its own, call `gate`. Then call `end`. It names what is missing, or what nobody
checked. Once it has ended the work, bring its branch into the main version, unless they said otherwise: a yes to
building covers it, also one in the request itself, and so does a wish that needed no question. Where the check left
something serious open, ask them first. Run `git switch --no-overwrite-ignore <main version>` and then
`git merge <branch>`. Where Git refuses, or stops at a conflict, run `git merge --abort`, switch back to the branch and
tell them what Git said.

Then write the closing message, in their language, in fifteen lines and about 200 words at most, without the names of
commits, of orchestra's own calls and of files they never open:

- what they have now, and how they use it;
- "What you need to do": what is theirs, or "Nothing.";
- "Good to know": what `end` says that nobody checked, or that nothing changed since the check, and what of the check,
  or of what you saw yourself, you left as it is, with the reason; and where their request was the yes, what you took
  for granted, the level it was checked at, by whom and why, how long it took and what is known of their week;
- that they can simply write here what should be different, and with it each extra you thought of and did not build,
  with what it gives.

When they do, ask first what section 3 would have you ask, if anything. Then call `open` with the work's name, their
words and the level that this wish needs by itself, whatever the work had, or with `unchecked`. Build it as in
section 4, send whoever checked the work the one message that `open` gives in place of section 5, and mend what comes
back: that one look is all it gets, unless `end` asks for more.

Push, publish, send anything else out, such as a mail, and delete what is theirs only on their word. Where they say that
they leave, call `away` with their words, build what you would have recommended, and name it at the end.
