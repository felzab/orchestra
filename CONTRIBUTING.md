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

`scripts/drive.sh` runs one of the proofs that GitHub's machines run for `.github/workflows/drives.yml`, and
ends with exit code 0 where it holds. Give it a folder that does not exist yet. Its heading lists the proofs.
Of them `session` alone needs a sign-in and counts against your usage. This one tests that orchestra can keep
its files on your computer:

```sh
scripts/drive.sh ../orchestra-doctor doctor
```

`node scripts/claude.ts` runs Claude Code with whatever arguments follow it. Where Windows has no `claude`
on its path, it takes the desktop app's own program in a shell that the app started, and otherwise the
`claude` in WSL.

If orchestra is also installed on your computer, read "Two orchestras" in
[`.claude/CLAUDE.md`](.claude/CLAUDE.md) first: a session you open in the clone runs the installed copy.

## Checks

A pull request must pass each of these with exit code 0, run from the root of your clone:

```sh
pnpm install --frozen-lockfile
pnpm run gate
claude plugin validate --strict .
claude plugin test .
```

Where Windows has no `claude` on its path, write `node scripts/claude.ts` in place of `claude` in the last
two, as in `node scripts/claude.ts plugin test .`.

`pnpm run gate` runs the type check, the linter, knip, which finds code and packages nothing uses, and the
checks in `checks/`, all four at once. What each one printed comes whole when that one ends, and all four run
to their end where one fails. While you work, the table in [`.claude/CLAUDE.md`](.claude/CLAUDE.md) says
which of them your change needs. For a change in `docs/` alone `pnpm run checks` is enough: CI runs the
others.

On each pull request into `main`, and again after its merge, CI runs the same checks on Windows, macOS and
Linux with the latest release of Claude Code, and reads the workflows for security faults. Its job `gate`
is green only where all of that passed. GitHub often has no Mac free and then gives up on that job after
about 15 minutes, with none of its steps run. That is no fault of your change: the maintainer starts the job
again.

## What the repository does not take

The plugin takes no third-party runtime dependency: it runs on Claude Code alone, and on Git for work
that changes files. The packages in `package.json` are development tools, and one more needs a job that
none of them does; pnpm refuses a release younger than seven days. The repository also takes no feature
that leaves out Windows, macOS or Linux, no message that interrupts a person who has nothing to act on,
and no check, document or option that nobody would miss. The goals behind this stand in
[`.claude/orchestra/goals.md`](.claude/orchestra/goals.md) and [`guide/goals.md`](guide/goals.md).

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
| An operation, its tool and its name after `/orchestra:do` | one name for all three: one or two lower-case words in kebab-case, such as `begin` or `status` | the list in `mod/ops/registry.ts`, where an operation has one name |
| A test or a check | the name of what it tests, with `.test.ts` in `tests/` or `.check.ts` in `checks/` | the two runners, which start no other file |
| A checklist | the noun of what it guards, such as `logic` or `words` | the reviewer |
| A key in a state or configuration file | camelCase, but for the dotted `land.steps` and `tree.setup` | the reviewer |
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

3. Open the pull request on GitHub, which proposes `main` as its base branch, and fill in the template.

On your first pull request the checks start once the maintainer has approved them.

Each commit subject reads `Scope: what is true now`, in at most 72 characters, since GitHub cuts a
longer one short in its lists, for example `Docs: The install steps name the marketplace command`. The
scope is one of these, or two joined by ` + ` for a commit that spans both:

| Scope | What it covers |
| --- | --- |
| `Mod` | the program: `mod/`, `hooks/` and `types/` |
| `Guide` | `guide/`, `jobs/` and `checklists/`, the rules orchestra's agents work by |
| `Agents` | `agents/`, the definitions of the agents |
| `Pages` | `skills/`, the pages of the commands |
| `Evals` | `evals/` |
| `Tests` | `tests/` and `checks/`, where a commit changes nothing else |
| `Docs` | `docs/` and the documents in the root |
| `CI` | the workflows, Dependabot's file and zizmor's |
| `Repo` | the manifests, the development tools, `scripts/`, `.claude/`, the issue forms and the rest |

A merge commit's subject is `Merge <name> into <branch>`. Give your own merge that subject with
`git merge -m`.

## Evaluations

A change to what a start says, on `skills/start/SKILL.md`, `guide/coordinator.md` or `guide/planning.md`, is
evaluated by the four cases in `evals/start-shapes/`. Each run plays a start with a real model, takes some
minutes and counts against your own weekly limit. Run it on Linux or in WSL, from the root of your tree, with
the effort named, since the tool may choose a lower one by itself:

```sh
CLAUDE_CODE_EFFORT_LEVEL=high claude plugin eval . --eval-dir evals --case 'start-shapes-*' --runs 3 --scaffold --ablation none \
  --allow-tools Bash --model claude-opus-5-6 --judge-model claude-opus-5-6 --trust-plugin --no-publish
```

Two more cases measure the review, on Linux or in WSL too. The first takes far more of your weekly limit than a start:

- **`review-planted-faults`** has a change of about 900 lines reviewed into which thirteen faults are planted, one for
  each class of fault, and says which of them the review found and which reader found each. Run it after a change to
  `checklists/`, to `jobs/review-code.md` or to who reads what: it shows that no class of fault has lost its reader. It
  cannot show which of two ways of reviewing is better, since one careful reader with no checklist finds all thirteen.
  What the faults are stands in `evals/review-planted-faults/key/`: do not read it while you change what a reader works
  by.

  An evaluation gives no agent a copy of the project of its own, which some readers need. So the run is an ordinary
  session, and one agent that holds the key grades what it left. Runs took 10 to 19 minutes and 0.4 to 1 percent of a
  normal week of the largest plan; the grading takes less than a minute and adds next to nothing. Read first what is used,
  with `claude -p "/usage"`, and begin only while the week stands below 97.5 percent, since this run sends out no further
  agent from 99 percent on.

  Nothing is hidden from an ordinary session. So the last commit of your tree goes into a folder without `evals/`, which
  names the faults, and without this page, which leads there. And nothing is graded before all runs are made, since Claude
  Code keeps the conversation of the agent that grades, and it names the faults too. From the root of your tree, which in
  WSL is a clone made there, since Git cannot read a worktree of Git on Windows, with another number for each further run:

  ```sh
  planted=$PWD/evals/review-planted-faults
  rm -rf ~/shedbook/candidate
  mkdir -p ~/shedbook/candidate ~/shedbook/run-1/work
  git archive HEAD -- . ':!evals' ':!CONTRIBUTING.md' | tar -x -C ~/shedbook/candidate
  (cd ~/shedbook/run-1/work && bash "$planted/fixture.sh" ~/shedbook/run-1/data)
  request=$(cat "$planted/request.md")
  bash ~/shedbook/candidate/scripts/candidate.sh ~/shedbook/run-1 "$request" --model claude-opus-5-6 \
    --effort high --permission-mode dontAsk \
    --allowedTools Read Glob Grep Skill Agent TaskStop Bash SendMessage </dev/null
  ```

  Without `--effort high` the coordinator can run at `medium`, while the agents always run at `high`. A run counts
  once it has ended with 0 and its last words are the handback. Once all are made, grade each:

  ```sh
  python3 "$planted/key/grade.py" ~/shedbook/run-1/work/evidence
  ```

  The agent first grades findings made by hand, whose faults are known. Where it has one of them wrong, the command says
  so, ends with 1 and grades no run: start it again, and mend the key where that happens twice. The table names each
  finding by its id in the ledger, so that you can read one you doubt.

  Delete `~/shedbook` at the end, and in `~/.claude/projects` the folders of the runs and of the gradings, whose names
  begin with `-tmp-tmp`: they name the faults. After a change to the case itself run `python3 "$planted/key/prove.py"`,
  which needs no model. After a change to `key/answer-key.md` or `key/grade.py` give `grade.py` the folder `key/sample` too: every fault
  has to be found by FOUND and by nobody else.
- **`small-change`** has a small, harmless request built at the level `simple`, and asks whether Claude makes the change
  itself without a plan, one fresh agent checks it, and the closing message says who did and why that is enough. Run it
  after a change to how such a work goes. Every run has to meet every criterion. `one-agent` also counts
  a call that orchestra refused and Claude then made right, which is no fault: leave out a run that misses it by such a
  call alone, and make another in its place. The case does not measure how well the agent checks.

  The run is an ordinary session here too, since the agent gets a copy of the project of its own. A run took 1 to 2
  minutes and, with its grading, about 0.05 percent of a normal week of the largest plan. From the root of your tree, with another
  number for each of three runs, one after the other:

  ```sh
  small=$PWD/evals/small-change
  rm -rf ~/audioshelf/candidate
  mkdir -p ~/audioshelf/candidate ~/audioshelf/run-1/work
  git archive HEAD -- . ':!evals' ':!CONTRIBUTING.md' | tar -x -C ~/audioshelf/candidate
  (cd ~/audioshelf/run-1/work && bash "$small/fixture.sh" ~/audioshelf/run-1/data)
  request=$(awk 'n > 1 && NF { found = 1 } found; /^---$/ { n++ }' "$small/prompt.md")
  bash ~/audioshelf/candidate/scripts/candidate.sh ~/audioshelf/run-1 "$request" --model claude-opus-5-6 \
    --effort high --permission-mode dontAsk \
    --allowedTools Read Glob Grep Skill Agent TaskStop Bash Write Edit SendMessage \
    --output-format stream-json --verbose </dev/null >~/audioshelf/run-1/said.jsonl
  ```

  Once all have ended with 0, grade them together:

  ```sh
  bash "$small/grade.sh" ~/audioshelf/graded ~/audioshelf/run-1 ~/audioshelf/run-2 ~/audioshelf/run-3
  claude plugin eval ~/audioshelf/graded --runs 1 --concurrency 4 --scaffold --ablation none --model claude-opus-5-6 \
    --judge-model claude-opus-5-6 --threshold 1.0 --max-cost-usd 5 --trust-plugin --no-publish --json ~/audioshelf/graded.json
  ```

  Delete `~/audioshelf` at the end.

Name the judge: the small model that judges by default failed four of twelve starts that were right.
If you cannot run an evaluation, say so in the pull request under "Left undone".

A change to a page in `guide/` or `jobs/`, or to a definition in `agents/`, needs the two-reader test,
which is no evaluation. [`.claude/rules/pages.md`](.claude/rules/pages.md) says how it goes, and its
tasks lie in `evals/pages/`. If you cannot run it, say so in the pull request under "Left undone".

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
   plugin's folder. Start its latest release so in your clone, on Windows in Git Bash, and leave it with `/exit`:

   ```sh
   CLAUDE_CODE_USE_POWERSHELL_TOOL=1 claude --plugin-dir .
   pnpm exec tsc -p tsconfig.json --typeRoots .claude-plugin/types --types claude-code-tools
   ```

   The start writes `.claude-plugin/types/claude-code-tools/index.d.ts`, which Git ignores. The second
   command reads that file, and `pnpm run types` never does. On macOS and Linux the start needs PowerShell 7 too,
   since this check fails where that file lacks the tool `PowerShell`. An error names a test that still gives a
   tool the old field. The program reads that field by its name, mostly in `mod/core/tool-calls.ts`: change it
   there as well. The type check cannot see each field, so compare with the file by eye what
   `mod/core/tool-calls.ts` reads of `Grep`, `Glob` and the shells, what `mod/events/search-limit.ts` reads of
   `Bash`, and `kept` in `mod/events/dispatch.ts`, the fields of `Agent`.
3. **Run the [evaluations](#evaluations)** that call for a run after one of the changes since the last release,
   which this lists:

   ```sh
   git diff --stat orchestra--v<last version> -- skills guide checklists jobs agents mod
   ```

   A change in `mod` or `agents` calls for `small-change` where it touches how such a work goes. Run all of them
   where `opus`, which the definitions in `agents/` name, has come to mean a new model since then, and put that
   model into the commands there. A case that fails holds the release.
4. **Set the version** in `version` of `.claude-plugin/plugin.json`, and give `CHANGELOG.md` a section with
   it and the date. Move "Known limits" into that section, without those that have ended. With the old version
   nobody gets the release.
5. **Raise the range under `engines`** in the same manifest, and the figure in `README.md`, only where the
   plugin uses something that Claude Code has had since a later release. Take a release that the desktop app
   brings too: in a shell that Claude started in the app, `"$CLAUDE_CODE_EXECPATH" --version` prints the app's.
   No code is kept for an older one.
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

   The tag reads `orchestra--v<version>`. By it `/orchestra:issue` tells a person that a newer release is out.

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

- **The environment `drives`**, for the hosted runs of `.github/workflows/drives.yml`. It admits the
  branches `drive/**`, `next` and `main`, and each job that uses it waits for the maintainer's approval,
  which GitHub asks for only once the jobs `proofs` are green. It holds the secret
  `CLAUDE_CODE_OAUTH_TOKEN`. The last command is for the maintainer and prints the secret's name and the day
  it was stored: the token ends a year after that day. Make a new one only when such a run is next wanted.

  ```sh
  gh api "repos/{owner}/{repo}/environments/drives" --jq ".protection_rules[] | .type, .reviewers[]?.reviewer.login"
  gh api "repos/{owner}/{repo}/environments/drives/deployment-branch-policies" --jq ".branch_policies[].name"
  gh secret list --env drives
  ```

- **Four labels for issues**, each with one sentence that describes it: `fault` for what orchestra
  reports by itself, and `report`, `question` and `wish` for the three forms. GitHub's own labels stand
  beside them.

  ```sh
  gh label list --json name,description
  ```

- **How a pull request is merged:** by a merge commit alone, never squashed or rebased.

  ```sh
  gh repo view --json mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed
  ```

- **Security.** Private reporting of vulnerabilities is on, and so are Dependabot's alerts, secret
  scanning and the refusal of a push that holds a secret. The second and the third command are for the
  maintainer. The second prints nothing and ends with exit code 0 while the alerts are on.

  ```sh
  gh api "repos/{owner}/{repo}/private-vulnerability-reporting"
  gh api "repos/{owner}/{repo}/vulnerability-alerts"
  gh api "repos/{owner}/{repo}" --jq ".security_and_analysis"
  ```

### Seen on a page

- **Automatic updates from orchestra's marketplace.** Each person has this switch in their own Claude
  Code: type `/plugin` in a terminal session and open orchestra's entry under **Marketplaces**. It is off
  by default, so a release reaches a person by itself only once they switch it on.
- **The daily job's schedule.** The daily job is `.github/workflows/watch.yml`, which runs the checks, and the
  proofs that need no model, with the newest release of Claude Code. GitHub mails a failed run to whoever last
  changed the schedule or switched the job on again, where their notification settings say so. A run in which
  only a Mac is red, with no step run, and the jobs that wait for it, found no free machine: start it again with
  **Re-run failed jobs**. GitHub switches the schedule off after 60 days without activity in the repository. One
  click switches it on again: open the repository's **Actions** tab, choose `watch` in the left sidebar and
  click **Enable workflow**.
