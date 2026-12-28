# Working on orchestra

An id such as M3 names a rule in `guide/`, which holds its text.

- **Secrets:** FL3 in `guide/method.md`. This repository, its issues and its workflow logs are public.
  A workflow reads Claude Code's token from a GitHub environment alone, since a workflow on any branch
  could read a secret of the repository.
- **Branch and pull request:** work on a branch and open its pull request as a draft into `main`. The form of
  a commit stands in `CONTRIBUTING.md`, and the checks to run stand below.
  Marking the pull request ready and merging it fall under M8 in `guide/coordinator.md`. No commit and no
  pull request is signed by an AI or names one as its author. Deny rules in `.claude/settings.json` refuse
  `gh pr ready`, `gh pr merge`, a forced push and `git reset --hard`. They can also match a `-f`,
  `--force`, `--hard` or `+word` of another command in the same call, so run `git push` and `git reset`
  each in a call of its own. Behind `git -C <folder>` they match such a word after `push` or `reset` in a
  commit's message too: pass it with `-F <file>`. A run that waits for an approval is read with
  `gh run view`, since every `gh api` call that names `pending_deployments` or `approveDeployments` is
  refused.
- **A check's result:** M3 in `guide/method.md`, with the exit code read as T5 in `guide/traps.md` says.
- **Two orchestras:** where orchestra is installed, a session in this folder runs the installed copy and
  not the files here. `claude --plugin-dir .` replaces it without a message, and `claude plugin list`
  goes on naming the installed one. Both keep their data in the same folder. So try a change with
  `scripts/candidate.sh`, which gives it a folder of its own, and for M3 name the copy that ran.

## The checks a change needs

Run them from the root of your own tree. Run `pnpm install --frozen-lockfile` there first, and again after a
merge that changes `pnpm-lock.yaml`.

| What you changed | What you run |
| --- | --- |
| any file | `pnpm run checks` |
| a `.ts` file | also `pnpm run types`, `pnpm run lint` and `pnpm run unused` |
| `package.json`, `pnpm-lock.yaml` or a tool's settings, such as `eslint.config.js`, `knip.json` or `tsconfig.json` | `pnpm run gate`, which runs these four |
| `mod/`, `tests/` or `types/` | also `node scripts/claude.ts plugin test .` |
| `.claude-plugin/`, `hooks/`, `mod/`, `tests/`, `types/`, `skills/` or `agents/` | also `node scripts/claude.ts plugin validate --strict .` |
| `pages/`, `scripts/page/` or `scripts/page-test.ts` | also `node scripts/page-test.ts`, in Git Bash on Windows, which needs Claude Code and Edge or Chrome |
| a page in `guide/` or `jobs/`, a definition in `agents/`, or a page in `skills/` that has tasks in `evals/pages/` | also the two-reader test in `.claude/rules/pages.md` |

## Seeing a change work

The tests stand in for Claude Code itself. A change to what reaches a person or the model through it, such as
a hook, a command or a tool, is seen once in a run: load your tree's plugin for that run, in Git Bash on
Windows, with a folder inside your scratch folder. Never install it.

- `scripts/candidate.sh <folder> loaded` ends with 0 where the mod loaded. Run it first: without the mod a
  typed command reaches a model as a prompt and can still end with 0.
- `scripts/candidate.sh <folder> "<prompt>" </dev/null` runs one prompt and ends with Claude Code's own exit
  code. Put no `MSYS_NO_PATHCONV=1` before it: the script itself keeps a prompt that opens with `/orchestra:`
  as it is. What orchestra wrote lies under `<folder>/data` and `<folder>/cache`.

Runners: what a command of orchestra's prints is the program's own text and counts as a result. Where a model
answered, take the result from the exit code and from what orchestra wrote, never from the model's words.
