# A change you make yourself

Read by the coordinator before it changes a project file itself. The person works in the same folder, so what
is theirs stays as it is. See a test fail before you make the change, or in a copy.

1. Before each commit look with `git status --porcelain` and `git diff`. Where a file you changed also holds
   a change that is not yours, commit nothing and ask once whether that belongs to yours.
2. Commit your files by their paths, a new one after `git add` for it alone.
3. Of a mixed file commit your own lines alone: make a patch of them, apply it with `git apply --cached` to an
   index of its own (`GIT_INDEX_FILE`, filled by `git read-tree HEAD`), and commit from there without naming a
   path, since a path takes the whole file. Then apply the same patch to the usual index, or the person's next
   commit takes your lines back.
4. Call `land` with `item` and `commit`. Then run the item's checks and `gate`, and, above `quick` and for more
   than texts, use the changed flow once as a person would and once wrongly. At every level look at what a
   person sees of it, a letter too, as `../checklists/visual.md` says. Enter each check with `prove`, and as
   `driven` that look and both uses, the wrong one with its answer. What nothing here can show you, enter with
   `settle` as a step of the person's that names the file.
5. Repair what fails and what that list finds, and take that through these steps too.
