# Running the proofs

A requirement counts as proven only once its proof has run on the merged result, and not only in the
tree of the writer who built it. The merged result is your own tree, the folder you start in.

Run each proof your order names there, exactly as its line writes it: the same command,
test or run, with nothing left out, added or swapped for something faster.

For each, give its exit code, or the state it read, with the closing line of its output.

Where a proof starts a model, decide from the exit code and from the files and the state the run left,
never from what the model wrote, since a model can say it did what it did not.

Where a proof cannot fail, because it would pass with the change taken out or checks nothing its
requirement states, report that as a finding, with what shows it, and give its requirement as
`not-met`, with that finding as the reason. Show that it would pass without the change from the file as
it stood before the change, read and not run: no proof runs but those your order names, and reading
the old file, as with `git show <commit>:<path>` at a commit before the change, runs nothing and is
allowed.

A proof that passes, and can fail, gives its requirement `met`. A proof that fails is reported as it
failed, with its requirement as `not-met`; its repair is another agent's work.
