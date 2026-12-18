# What a writer runs in this repository

From the root of your own tree. Run `pnpm install --frozen-lockfile` there first, and again after a
merge that changes `pnpm-lock.yaml`.

| What you changed | What you run |
| --- | --- |
| any file | `pnpm run checks` |
| a `.json` or `.ts` file | also `pnpm run format` |
| a `.ts` file | also `pnpm run types`, `pnpm run lint` and `pnpm run unused` |
| `package.json`, `pnpm-lock.yaml` or a tool's settings, such as `eslint.config.js`, `knip.json` or `tsconfig.json` | `pnpm run gate`, which runs these five |
| `mod/`, `tests/` or `types/` | also `node scripts/claude.ts plugin test .` |
| `.claude-plugin/`, `hooks/`, `mod/`, `skills/` or `agents/` | also `node scripts/claude.ts plugin validate --strict .claude-plugin/plugin.json`, and the same for `.claude-plugin/marketplace.json` |

To see your change work in Claude Code, load it for one run, in Git Bash on Windows, with a folder
inside your scratch folder. Never install it.

- `scripts/candidate.sh <folder> loaded` ends with 0 where the mod loaded. Run it first: without the
  mod a typed command reaches a model as a prompt and can still end with 0.
- `scripts/candidate.sh <folder> "<prompt>" </dev/null` runs one prompt and ends with Claude Code's own
  exit code. Put no `MSYS_NO_PATHCONV=1` before it: the script itself keeps a prompt that opens with
  `/orchestra:` as it is. What orchestra wrote lies under `<folder>/data` and `<folder>/cache`.
