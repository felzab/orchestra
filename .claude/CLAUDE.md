# Working on orchestra

An id such as M3 names a rule in `guide/`, which holds its text.

- **Secrets:** FL3 in `guide/method.md`. This repository, its issues and its workflow logs are public.
  A workflow reads Claude Code's token from a GitHub environment alone, since a workflow on any branch
  could read a secret of the repository.
- **Branch and pull request:** work on a branch and open its pull request as a draft into `next`, with the
  template filled in. The form of a commit and the checks to run stand in `CONTRIBUTING.md`. Marking the
  pull request ready and merging it fall under M8 in `guide/coordinator.md`. No commit and no pull request
  is signed by an AI or names one as its author. Deny rules in `.claude/settings.json` refuse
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
