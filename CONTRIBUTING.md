# Contributing

Reports, questions, wishes and pull requests are welcome. Open an issue from the form that fits: a
report of something wrong, a question or a wish. Before a large change, open a wish first, so that the
design is agreed before you build it. Everyone taking part follows
[the code of conduct](CODE_OF_CONDUCT.md).

Report a vulnerability privately through
[GitHub's form](https://github.com/felzab/orchestra/security/advisories/new), never in an issue. Only the
newest release is mended.

## Set up

You need four programs. Python is not among them.

- **Git.** On Windows take [Git for Windows](https://git-scm.com/downloads/win), whose Git Bash runs
  this repository's shell scripts.
- **[Node](https://nodejs.org/en/download) 26.** The exact release CI uses stands in `.node-version`.
- **pnpm 10.5 or later:** `npm install -g pnpm`. It fetches the exact release `package.json` names by
  itself. An older one stops with the misleading words "packages field missing or empty".
- **[Claude Code](https://code.claude.com/docs/en/setup), its latest release.** The plugin is built for
  that one, and CI tests no other. The `engines` of its manifest names the oldest release it can still be
  installed on. A change that needs a newer one raises that figure, and no code is kept for an older one.
  `claude --version` prints yours. The desktop app puts no `claude` on the path of Windows. The scripts of
  this repository find the app's own in a shell that the app started; for any other shell install it
  there, or in WSL.

To work in WSL, install all of them there. The `npm` and `pnpm` it finds without that are those of
Windows, and they stop at a clone in WSL with a message about a folder of Windows.

Then:

1. Clone the repository:

   ```sh
   git clone https://github.com/felzab/orchestra.git
   cd orchestra
   ```

2. Install the development tools:

   ```sh
   pnpm install --frozen-lockfile
   ```

3. Run the checks, which end with exit code 0 in a fresh clone:

   ```sh
   pnpm run gate
   ```

`pnpm run` installs nothing by itself. Where the packages are missing or no longer match the lockfile, as
after a merge that changed it, it stops and says so: repeat step 2.

## Try your clone

`scripts/candidate.sh` starts Claude Code once, with your clone's plugin loaded for that run alone, and
installs nothing. Its first argument is a folder outside every checkout, where the run works and
orchestra keeps its files. On Windows call it in Git Bash, or in WSL where neither Windows nor the shell
has Claude Code.

```sh
scripts/candidate.sh ../orchestra-try loaded
scripts/candidate.sh ../orchestra-try "/orchestra:status" </dev/null
```

The first line ends with exit code 0 where the plugin's program loaded, and needs no sign-in. The second
runs one prompt and ends with Claude Code's own exit code. A prompt that a model answers needs you signed
in and counts against your usage.

`scripts/drive.sh` runs one of the proofs in real runs of Claude Code, and ends with exit code 0 where it holds.
Give it a folder that does not exist yet. Its heading lists the proofs. None needs a sign-in or counts against your
usage. This one has Claude Code take a small work from the request to its end:

```sh
scripts/drive.sh ../orchestra-work work
```

`node scripts/claude.ts` runs Claude Code with whatever arguments follow it. Where Windows has no `claude`
on its path, it takes the desktop app's own program in a shell that the app started, and otherwise the
`claude` in WSL.

If orchestra is also installed on your computer, read "Two orchestras" in
[`.claude/CLAUDE.md`](.claude/CLAUDE.md) first: a session you open in the clone runs the installed copy.

## Checks

A pull request must pass this with exit code 0, run from the root of your clone:

```sh
pnpm install --frozen-lockfile
pnpm run gate
```

`pnpm run gate` runs side by side the type check, the linter, knip, which finds code and packages nothing uses,
the checks in `checks/`, Claude Code's own validation of the plugin, and the tests in `tests/`. What each one
printed comes whole when the others beside it have ended too, and all run to their end where one fails. While you
work, [`.claude/CLAUDE.md`](.claude/CLAUDE.md) says under "Checks" which of them your change needs. For a change in
`docs/` alone `pnpm run checks` is enough: CI runs the others.

It must also pass the proofs: orchestra installed from the marketplace's file, a command of its own in a real
run of Claude Code, a whole work with the agent that checks it, and the page of questions in a browser. CI
runs them, so run them yourself only after a change they could notice. They take one to two minutes and need
Edge or Chrome, and on Windows Git Bash:

```sh
scripts/drive.sh ../orchestra-proofs all
```

Delete the folder afterwards. The proof of the installation takes your last commit, and every other one the files as
they stand.

The proof `work` is there because the tests in `tests/` run against a made-up Claude Code, and stay green where the real
one changes how an agent starts, gets its copy or reports, or how a call is refused. It has the real one take a small
work to its end, and a local server asks for the calls in the model's place. Where it is red, it prints what it saw
beside what it wanted. Red in your pull request and green on `main` with the same release of Claude Code, your change
broke something. Red in the daily run, where nothing changed here, a new release of Claude Code did: mend what rests on
the old way, in `mod/` or among the calls in `scripts/work-test.ts`, and then what the tests and
[`docs/platform.md`](docs/platform.md) say of it.

On each pull request into `main`, and again after its merge, CI runs all of this with the latest release of Claude
Code: the checks, the validation, the tests and the proofs on Windows, macOS and Linux, and the type check, the
linter and knip on Linux alone, since they give the same answer everywhere. It also reads the workflows for
security faults. Its job `gate` is green only where all of that passed. GitHub sometimes has no Mac free and then gives
up on that job after about 15 minutes, with none of its steps run. That is no fault of your change: the maintainer
starts the job again. A branch named `drive/<name>` starts the same run at each push, without a pull request.

## What the repository does not take

The plugin takes no third-party runtime dependency: it runs on Claude Code alone, and on Git for work
that changes files. The packages in `package.json` are development tools, and one more needs a job that
none of them does; pnpm refuses a release younger than seven days. The repository also takes no feature
that leaves out Windows, macOS or Linux, no message that interrupts a person who has nothing to act on,
and no check, document or option that nobody would miss.

## What the repository publishes

The maintainer's name in `LICENSE` and in the two manifests under `.claude-plugin/`, the maintainer's
GitHub handle in each address of the repository, and the maintainer's GitHub noreply address on each
commit are published on purpose. No other person's name, no path of one machine and no private
project's name belongs in a file or a commit message.

## Names

| Thing | Rule | Held by |
| --- | --- | --- |
| Files and folders | kebab-case in lower case. A name a tool looks up keeps the tool's case, such as `SKILL.md`, `README.md` or `plugin.json` | the linter for `.ts` files and their folders, the reviewer for every other |
| TypeScript values and functions | camelCase, with no upper-case constants | the linter |
| TypeScript types | PascalCase, with no `I` in front | the linter |
| A tool of orchestra's and its file in `mod/ops/` | one name for both: one lower-case word, such as `begin` | the reviewer |
| A test or a check | the name of what it tests, with `.test.ts` in `tests/` or `.check.ts` in `checks/` | the two runners, which start no other file |
| A key in a state or configuration file | camelCase | the reviewer |
| A term | one word for one thing, and one thing for one word | the reviewer |

## Commits and pull requests

Send one pull request per change, into `main`:

1. Make a branch in your clone, and commit your change there:

   ```sh
   git switch -c <branch>
   ```

2. Push it. Only the maintainer can push to this repository, so
   [fork it on GitHub](https://github.com/felzab/orchestra/fork) first and push to your fork:

   ```sh
   git remote add fork https://github.com/<your GitHub name>/orchestra.git
   git push -u fork <branch>
   ```

3. Open the pull request on GitHub, which proposes `main` as its base branch, and say what changes and why.

The checks of your pull request start once the maintainer has approved them, after each push anew.

Each commit subject reads `Scope: what is true now`, in at most 72 characters, since GitHub cuts a
longer one short in its lists, for example `Docs: The install steps name the marketplace command`. The
scope is one of these, or two joined by ` + ` for a commit that spans both:

| Scope | What it covers |
| --- | --- |
| `Mod` | the program: `mod/`, `hooks/` and `types/`, and `agents/`, the page of whoever checks |
| `Guide` | `guide/`, the pages Claude reads where a start or a command sends it there |
| `Pages` | `skills/`, the pages of the commands |
| `Evals` | `evals/` |
| `Tests` | `tests/` and `checks/`, where a commit changes nothing else |
| `Docs` | `docs/` and the documents in the root |
| `CI` | the workflows, Dependabot's file and zizmor's |
| `Repo` | the manifests, the development tools, `scripts/`, `.claude/`, the issue forms and the rest |

## Evaluations

A change to `skills/start/SKILL.md`, to `guide/waiting.md`, or to how a work is checked can also need an evaluation, which
runs a real model. [`evals/README.md`](evals/README.md) says which and how. If you cannot run it, say so in the pull request.

Claude works by the words of its pages, so a small change of wording can change what it does, and no check sees that. A
change to a page in `guide/`, or to one in `skills/` or `agents/` that has tasks in `evals/pages/`, is therefore merged only
after the two-reader test, which is no evaluation. A mended spelling mistake needs none.

1. The page's tasks stand in `evals/pages/<page>.md`, those of a page in `skills/` under its folder's name, such as
   `start.md`: first the situations, then what is expected in each, with the page's section in brackets. Take those of the
   sections that changed, before a release all. Commit a new task before the readers start.
2. Give each of two fresh agents a copy of the page and these situations in a folder outside the repository, and no path
   into it, since the file holds the answers too.
3. The page passes when both do what is expected in each. After a miss change it and take two new readers. A
   question a reader asks about the page is a finding: repair the page, or say why it stays.

Where you can start no agents, say in the pull request that the test is due. The other pages of `skills/` have no such
test: say there which wording changed.

## Releasing

The maintainer makes a release. Steps 1 to 5 go into `main` by a pull request, in this order, and step 6
follows its merge. Whoever updates gets the new version from that merge on, so everything is proven before it.
Whoever installs between two releases gets the newest commit of `main` under the old version's number, and no
repair of it before the next release. So release soon after a merge that changes what people run.

1. **Move these development tools by hand:** pnpm in `packageManager` of `package.json`, Node in
   `.node-version`, and with a new major release of Node `@types/node`, for which Dependabot's own proposal is
   closed until then. `pnpm install` brings the lockfile in line.
2. **Look whether the fields of Claude Code's own tools still have their names,** such as `file_path` of
   `Edit`. No published file holds them, but Claude Code writes them down when it starts in a terminal with a
   plugin's folder. Start its latest release so in your clone and leave it with `/exit`, on Windows in Git Bash,
   since on macOS and Linux that file lacks the tools `PowerShell` and `Grep` and the check fails:

   ```sh
   CLAUDE_CODE_USE_POWERSHELL_TOOL=1 claude --plugin-dir .
   pnpm exec tsc -p tsconfig.json --typeRoots .claude-plugin/types --types claude-code-tools
   ```

   The start writes `.claude-plugin/types/claude-code-tools/index.d.ts`, which Git ignores. The second
   command reads that file, and `pnpm run types` never does. An error names a test that still gives a tool the
   old field. The program reads such a field by its name: change it there as well. The type check cannot see
   each one, so compare with the file by eye what `mod/events/allow.ts` and `mod/events/away.ts` read of the
   tools for files and the shells, `mod/events/checks.ts` of `Agent`, `mod/events/answers.ts` of
   `AskUserQuestion`, and `mod/events/search-limit.ts` of the result of `Bash`.
3. **Run the evaluations** that call for a run after one of the changes since the last release, and the two-reader
   test of each page that changed. [`evals/README.md`](evals/README.md#before-a-release) says which evaluations. A
   case that fails holds the release.
4. **Set the version** in `version` of `.claude-plugin/plugin.json`, and give `CHANGELOG.md` a section with
   it and the date. Move "Known limits" into that section, without those that have ended. With the old version
   nobody gets the release. A work can be open while orchestra is updated: where the record of a work changes so
   that the last release could not read it, or lacks what this one needs, raise `format` in `mod/core/work.ts`
   and read the old form too.
5. **Raise the range under `engines`** in the same manifest, and the figure in `README.md`, only where the
   plugin uses something that Claude Code has had since a later release. Take a release that the desktop app
   brings too: in a shell that Claude started in the app, `"$CLAUDE_CODE_EXECPATH" --version` prints the app's.
   The channel `stable` must have it as well ([D5](docs/platform.md#d5-the-lowest-release)). No code is kept for
   an older one.
6. **Tag it** once `gate` is green on the newest commit of `main`, on all three systems. In a clean checkout:

   ```sh
   git switch main
   git pull
   gh run list --workflow gate --commit "$(git rev-parse HEAD)" --limit 1
   ```

   The last command prints nothing until the run has begun. Where GitHub had no Mac free, start that job again
   with **Re-run failed jobs** on the run's page. Tag nothing without the Mac. Then see with the first of these two
   commands what would be tagged, and run the second:

   ```sh
   claude plugin tag --dry-run
   claude plugin tag --push
   ```

   The tag reads `orchestra--v<version>`. By it `git diff` finds what changed since the last release.

## Settings outside the tree

These settings stand in no file of the repository, so no diff shows when one changes.

### Held by GitHub

Run each command in your clone, signed in to the [GitHub CLI](https://cli.github.com). A command that a
line gives to the maintainer answers only to an account that administers the repository.

- **The rules on `main`.** A change arrives only through a pull request, which needs no approval, and
  with the check `gate` green. Nobody may force a push or delete the branch, and nobody can bypass the
  rules.

  ```sh
  gh ruleset view 29412380
  ```

- **The rule on `next`.** A change arrives only through a pull request, which needs no approval, and with
  the check `gate` green. Nobody may force a push or delete the branch, and nobody can bypass the rule.

  ```sh
  gh ruleset view 29915987
  ```

- **Three labels for issues**, `report`, `question` and `wish`, each set by the form of its name. GitHub's own
  labels stand beside them.

  ```sh
  gh label list --json name,description
  ```

- **How a pull request is merged:** by a merge commit alone, never squashed or rebased.

  ```sh
  gh repo view --json mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed
  ```

- **Security.** Private reporting of vulnerabilities is on, and so are Dependabot's alerts and its pull
  requests for known holes, secret scanning and the refusal of a push that holds a secret. Each run of the
  checks for a stranger's pull request waits for the maintainer. All commands but the first are for the
  maintainer. The second prints nothing and ends with exit code 0 while the alerts are on.

  ```sh
  gh api "repos/{owner}/{repo}/private-vulnerability-reporting"
  gh api "repos/{owner}/{repo}/vulnerability-alerts"
  gh api "repos/{owner}/{repo}" --jq ".security_and_analysis"
  gh api "repos/{owner}/{repo}/automated-security-fixes"
  gh api "repos/{owner}/{repo}/actions/permissions/fork-pr-contributor-approval"
  ```

### Seen on a page

- **Automatic updates from orchestra's marketplace.** Each person has this switch in their own Claude
  Code: type `/plugin` in a terminal session and open orchestra's entry under **Marketplaces**. It is off
  by default, so a release reaches a person by itself only once they switch it on.
- **The daily job's schedule.** The daily job is `.github/workflows/watch.yml`, which runs all that a pull
  request into `main` has to pass, with the newest release of Claude Code. GitHub mails a failed run to whoever
  last changed the schedule or switched the job on again, where their notification settings say so. A run in which
  only a Mac is red, with no step run, and the jobs that wait for it, found no free machine: start it again with
  **Re-run failed jobs**. GitHub switches the schedule off after 60 days without activity in the repository. One
  click switches it on again: open the repository's **Actions** tab, choose `watch` in the left sidebar and
  click **Enable workflow**.
