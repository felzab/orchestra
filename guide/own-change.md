# A change you make yourself

Read by the coordinator before it changes a file of the project itself. The person works in the same folder,
so what is theirs stays as it is.

1. Before each commit look with `git status --porcelain` and `git diff`. Where a file you changed also holds a
   change that is not yours, commit nothing and ask once what belongs to your change.
2. Commit your files by their paths, a new one after `git add` for it alone. That leaves out what else is
   staged.
3. Of a mixed file commit your own lines alone: make a patch of them, apply it with `git apply --cached` to an
   index of its own (`GIT_INDEX_FILE`, filled by `git read-tree HEAD`), and commit from there without naming a
   path, since a path takes the whole file. Then apply the same patch to the usual index, or the person's next
   commit takes your lines back.
4. Call `land` with `item` and `commit`. Then run the checks the item names and `gate`, and above `quick` use
   the changed flow once as a person would and once wrongly. Enter each with `prove`: what you did and what
   came.
5. Repair what fails and take the repair through these steps too.
