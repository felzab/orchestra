# What a runner runs in this repository

Load the plugin for one run from your own copy of the tree, in Git Bash on Windows, with a folder inside
your scratch folder. Never install it.

- `scripts/candidate.sh <folder> loaded` ends with 0 where the mod loaded. Run it first: without the
  mod a typed command reaches a model as a prompt and can still end with 0.
- `scripts/candidate.sh <folder> "<prompt>" </dev/null` runs one prompt and ends with Claude Code's own
  exit code. What a command of orchestra's prints is the program's own text and counts as a result.
  Where a model answered, take the result from the exit code and from what orchestra wrote under
  `<folder>/data` and `<folder>/cache`, never from the model's words.

To prove a check or a change, find what changed in the table and run the commands beside it, from the
root of your copy, after `pnpm install --frozen-lockfile`.

| What changed | What you run |
| --- | --- |
| any file | `pnpm run checks` |
| a `.json` or `.ts` file | also `pnpm run format` |
| a `.ts` file | also `pnpm run types`, `pnpm run lint` and `pnpm run unused` |
| `package.json`, `pnpm-lock.yaml` or a tool's settings, such as `eslint.config.js`, `knip.json` or `tsconfig.json` | `pnpm run gate`, which runs these five |
| `mod/`, `tests/` or `types/` | also `node scripts/claude.ts plugin test .` |
| `.claude-plugin/`, `hooks/`, `mod/`, `skills/` or `agents/` | also `node scripts/claude.ts plugin validate --strict .claude-plugin/plugin.json`, and the same for `.claude-plugin/marketplace.json` |
