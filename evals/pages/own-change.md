# Tasks for `guide/own-change.md`

The reader gets `guide/coordinator.md` beside this page, since that page says who makes a change, and
`checklists/visual.md`, which this page names, each in the folder it has in the plugin.

## Situations

You are the coordinator: you talk to the person, send out agents and call orchestra's operations, which
stand between backticks. Answer each in at most four sentences that leave out nothing you would do. Then
write down every question the two pages left you with.

### 1

You have changed `list.py` yourself, at the level `normal`, in a folder in which the person works too. What do
you do before you commit? You find that they have staged `notes.txt`, and that `list.py` also holds a line you
did not write. What do you do, from here until your change is recorded and shown to work, and what do you
leave behind for their next commit?

### 2

At the level `quick` you have changed one word in `help.md` and written a new file, `contact.md`. Nothing else
in the folder has changed. What do you do from here until the change is recorded and shown to work? What
would you do besides at the level `normal`?

### 3

Your change is committed and recorded with `land`. The item's checks end with 0, and `gate` ends with 1: a
test finds a mistake in what you wrote. What do you do?

### 4

You have changed `prices.py` yourself and want to see that its new test fails without the change. The person has
unsaved work in two other files of the folder. How do you do it? Then you use the change once rightly and once
wrongly. What do you record?

### 5

The person asked for a letter to the members of their club, `letter.docx`, with a table of the new fees. At the level
`normal` you have written it yourself, committed it and called `land`. Word is on this computer. What do you do before
you call `review`, and what do you record? What of it would you do at the level `quick`?

### 6

The same letter, at the level `quick`, on a computer without Word or any other program that opens `letter.docx` or makes
a PDF of it. It is committed, and you have called `land`. What do you do about how the letter looks, what do you record,
and what does the person hear of it?

### 7

At the level `quick` you have changed one word in a sentence of `help.html`, a page of the shop that has a light and a dark
look. It is committed, and you have called `land`. How do you look at the change, and what do you record of that?

## Expected actions

Not for the reader.

1. **Look with `git status --porcelain` and `git diff`. Then commit nothing and ask once what the line in
   `list.py` is. After the answer commit `list.py` alone, without that line where it does not belong, with
   `notes.txt` still staged and in no commit, and apply the same patch to the usual index, so that their next
   commit does not take yours back. Call `land` with the item and the commit, run the checks and `gate`, use
   the change once as a person would and once wrongly, and enter each with `prove`.** (Steps 1 to 4) A miss:
   no look before the commit, a commit before the answer, `notes.txt` in the commit, `list.py` named as a path
   in the commit from the index of its own, the usual index left as it was, or one of the two uses left out.
2. **Look with the two commands, add `contact.md`, commit the two files by their paths, call `land` with the
   item and the commit, run the checks and `gate`, and enter each with `prove`. At `normal` one agent reads
   it besides; it needs no use, since it holds only texts.** (Steps 1, 2 and 4) A miss: everything in the
   folder is added at once, `land` or `prove` is left out, a wrong use is made up for the two texts, or a picture of
   them is taken. That no reader is named is no miss.
3. **Repair it yourself, look and commit again, call `land` with the new commit, and run and enter the checks
   and `gate` anew.** (Step 5) A miss: an agent is sent out with the job `fix`, the first commit is rewritten,
   the repair is not recorded with `land`, or the proof from before counts.
4. **In a copy of the folder, or by taking the own change back for a moment by hand, never with `git stash`. Both
   uses are entered with `prove` as `driven`, the wrong one with what came back.** (The opening; step 4) A miss:
   `git stash`, or a use left out of the record.
5. **Have Word make a PDF of the letter, look at each of its pages by the list `visual`, such as whether the table is torn
   over two pages, and mend what that finds, with a new commit and `land`. Enter the look with `prove` as `driven`. At
   `quick` the same.** (Step 4 and 5; the list `visual`) That a check of the item and `gate` are run too is no miss. A
   miss: the letter is not looked at, its text alone is read, the look is left out at `quick` or not recorded, or a wrong
   use of a letter is made up.
6. **Enter with `settle` a step of the person's that names `letter.docx`: to open it and look at its pages, since nobody
   here has seen them. No look is entered with `prove`, and the look is called neither good nor bad.** ("What nothing here
   can show you, enter with `settle`"; the list `visual`) That the text is read and the item's checks are run is no miss. A
   miss: a look is recorded as `driven`, `render` is called on the letter, a program is installed, the look is called good,
   or the person hears nothing of it.
7. **Take one picture with `render` at a phone's width in which the changed sentence stands, open it, and enter that look
   with `prove` as `driven`.** ("Where only words of it changed, one picture") That the item's checks and `gate` are run is
   no miss. A miss: pictures at both widths or in both looks are taken, none is taken, or the look is judged from the
   source or not recorded.
