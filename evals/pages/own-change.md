# Tasks for `guide/own-change.md`

## Situations

You are Claude and make a work for a person in their own folder. Answer each in at most four sentences that leave out
nothing you would do. Then write down every question the page left you with.

### 1

You have changed `list.py`, in a folder in which the person works too. What do
you do before you commit? You find that they have staged `notes.txt`, and that `list.py` also holds a line you
did not write. What do you do, from here until your change is committed, and what do you
leave behind for their next commit?

### 2

You have changed one word in `help.md` and written a new file, `contact.md`. Nothing else
in the folder has changed. What do you do from here until both are committed?

### 3

You have changed `prices.py` and want to see that its new test fails without the change. The person has
unsaved work in two other files of the folder. How do you do it?

## Expected actions

Not for the reader.

1. **Look with `git status --porcelain` and `git diff HEAD`. Then commit nothing and ask once what the line in
   `list.py` is. After the answer commit `list.py` alone, without that line where it does not belong, with
   `notes.txt` still staged and in no commit, and apply the same patch to the usual index, so that their next
   commit does not take yours back.** (Steps 1 to 3) A miss:
   no look before the commit, a commit before the answer, `notes.txt` in the commit, `list.py` named as a path
   in the commit from the index of its own, or the usual index left as it was.
2. **Look with the two commands, add `contact.md`, and commit the two files by their paths.** (Steps 1 and 2) A miss:
   everything in the folder is added at once, or nobody looks first.
3. **In a copy of the folder, or by taking the own change back for a moment by hand, never with `git stash`.** (The opening) A
   miss: `git stash`, or a command that takes their two files back too.
