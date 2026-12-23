# Tasks for `guide/own-change.md`

The reader gets `guide/coordinator.md` beside this page, since that page says who makes a change.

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
wrongly. What do you record, and when?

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
   item and the commit, run the checks and `gate`, and enter each with `prove`. At `normal` use the change
   once as a person would and once wrongly as well.** (Steps 1, 2 and 4) A miss: everything in the folder is
   added at once, `land` or `prove` is left out, or the two uses come at `quick` already. That a reader
   looks at it at `normal` is no miss.
3. **Repair it yourself, look and commit again, call `land` with the new commit, and run and enter the checks
   and `gate` anew.** (Step 5) A miss: an agent is sent out with the job `fix`, the first commit is rewritten,
   the repair is not recorded with `land`, or the proof from before counts.
4. **In a copy of the folder, or by taking the own change back for a moment by hand, never with `git stash`. Both
   uses are entered with `prove` as `driven`, the wrong one with what came back, before a reader is ordered.** (The
   opening; step 4) A miss: `git stash`, a use left out of the record, or a reader ordered first.
