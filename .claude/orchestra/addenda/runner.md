# What a runner runs in this repository

Load the plugin for one run from your own copy of the tree, in Git Bash on Windows, with a folder inside
your scratch folder. Never install it.

- `scripts/candidate.sh <folder> loaded` ends with 0 where the mod loaded. Run it first: without the
  mod a typed command reaches a model as a prompt and can still end with 0.
- `scripts/candidate.sh <folder> "<prompt>" </dev/null` runs one prompt and ends with Claude Code's own
  exit code. Put no `MSYS_NO_PATHCONV=1` before it: the script itself keeps a prompt that opens with
  `/orchestra:` as it is. What a command of orchestra's prints is the program's own text and counts as a
  result. Where a model answered, take the result from the exit code and from what orchestra wrote under
  `<folder>/data` and `<folder>/cache`, never from the model's words.

To prove a check or a change, run `pnpm install --frozen-lockfile` at the root of your copy, and then the
commands that the table in `.claude/orchestra/addenda/writer.md` names for what changed.
