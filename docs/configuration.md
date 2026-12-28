# The configuration

Every value you can set for orchestra, what it does, and how to change it. None has to be set: an
entry without a value has its default.

The last column says whose an entry is. `person`: it is yours and holds in every project on this
computer. `project`: it is the same for everybody who works on the project, and stands in a file
that is committed with it. `both`: it is yours, and a project may set it too.

## The settings

### The week

| Entry | What it decides | Values | Default | Whose |
| --- | --- | --- | --- | --- |
| `usageStopPercent` | The share of the weekly limit, in percent, at which no new agent starts, and at which Claude stops building a work without a plan and tells you so. What is left of a session still goes out where it should end at most 2 points above. To go on past the stop in one session, say "run to the limit". 100 runs to the limit, and where extra usage is switched on for your account, orchestra then asks whether to go on with it, and asks again as each later session begins. Where you chose no figure, orchestra asks Claude Code which plan you have: 95 holds on Ultra (earlier called Max 20x), and 80 on every other plan, though the set-up offers 90 for Max, and where no answer comes | a whole number from 1 to 100 | `80`, and 95 on Ultra | `person` |
| `continueAfterReset` | Whether work that was held at the weekly stop goes on by itself after the weekly reset. It does where the reset is at most 24 hours away, this computer is on and the conversation still open then. `false`: it waits for you | `true`, `false` | `false` | `person` |

### What leaves this computer

| Entry | What it decides | Values | Default | Whose |
| --- | --- | --- | --- | --- |
| `faultReports` | What happens to a report of a fault in orchestra's own code. `show-first`: you are told in one line what broke, with the command that shows you the finished report, at most one in a conversation. The report becomes public on GitHub, under your name, only if you send it. Of any other fault you are told in one sentence. `never`: you are told of the fault alone, and the report stays on this computer | `show-first`, `never` | `show-first` | `person` |
| `publishPages` | Whether a page that puts a decision to you may be published to your own Claude account, where a phone can open it. `always`: it is published. `ask`: you are asked about each page first. `never`: the page stays a file on this computer, and you are not asked | `always`, `ask`, `never` | `never` | `person` |

### How the work is done

| Entry | What it decides | Values | Default | Whose |
| --- | --- | --- | --- | --- |
| `thoroughness` | How thoroughly work is checked where you say nothing else. `auto`: Claude chooses for each piece of work. `simple`: one agent that built none of it checks it. `thorough`: a second one tries to make the worst mistake happen. In a work above about 5,000 lines one more agent joins at either level. A work that goes by a plan is always checked thoroughly | `auto`, `simple`, `thorough` | `auto` | `person` |
| `reviewFixRounds` | How many rounds of fixes a reviewed part gets before orchestra stops and asks you | a whole number from 1 to 10 | `2` | `both` |
| `agentModel` | The model orchestra's agents run on, at high effort. Choose another than `opus` where your account may not use it. Which release `opus` means in the whole of Claude Code is set by the variable `ANTHROPIC_DEFAULT_OPUS_MODEL` | `opus`, `sonnet`, `haiku`, `fable` | `opus` | `person` |
| `searchTimeLimitSeconds` | The time limit of a shell command that only searches files and names no limit of its own. In auto and plan mode it is always 120 seconds | a whole number from 10 to 600 | `120` | `person` |

### What is kept

| Entry | What it decides | Values | Default | Whose |
| --- | --- | --- | --- | --- |
| `keepWorkingFilesDays` | How many days a finished session's working files are kept, and the Git branches with work that was discarded in it | a whole number from 0 to 3650 | `7` | `person` |

### This project

These four are needed only where a project has commands of its own or its sessions start from another branch than its
default one.

| Entry | What it decides | Values | Default | Whose |
| --- | --- | --- | --- | --- |
| `base` | The branch sessions start from. In a repository without a remote its default branch is not known, and the list that `/orchestra:setup` gives leaves this entry out | a branch's name | the repository's default branch | `project` |
| `gate` | The project's own check, run on the merged result | a command, or a list of commands with their paths | none | `project` |
| `land.steps` | The commands run on what is about to land, each where that work changed one of its paths: in an agent's copy of the project before its work is merged, and in your own folder for a small change Claude makes itself | a list of commands with their paths | `[]` | `project` |
| `tree.setup` | The command that makes an agent's fresh copy of the project able to run the project's tests, such as an install | a command | none | `project` |

## Changing a value of yours

`/orchestra:setup` asks you up to six questions: when to stop for the week, whether work that was held goes on by itself
after the weekly reset, how thoroughly work is checked, which model the agents run on, whether you are shown reports of
faults, and where pages go. A dialog holds four, so what is left comes in a second one right after the first. Where you
close the first, nothing is changed and the second does not come. Your answers to the first are saved before the second
opens.

Your first `/orchestra:start` asks them once by itself, in one dialog, all but two: until you choose otherwise here, work
that was held waits for you after the weekly reset, and the agents run on Opus. Type the command whenever you want to see
them again, also while orchestra works: the answers in force are marked "(current setting)", and the reply lists every
other value. A question is left out where it cannot apply: the first two where your account shows no weekly limit, and the
one on pages where this conversation can publish no page. Behind the command you can also say what you want, as in
`/orchestra:setup keep working files for 30 days`, and no dialog opens.

Say it in a conversation in which orchestra works ("keep working files for 30 days"), or type it:

```text
/orchestra:do config set='{"keepWorkingFilesDays": 30}'
```

The reply gives the old value and the new one, and the new one counts from the next time it is read.
A value you name stays until you change it; `null` gives the default back. `/orchestra:do config` alone
prints every entry with the value in force and where it came from.

The values stand in `my-settings.json`, which you can also edit by hand. It lies in the folder
`orchestra` under `~/.local/share` on Windows and Linux and under `~/Library/Application Support` on
macOS, or under the folder `XDG_DATA_HOME` names where that is set. A script has to write this file: the
command refuses to change a value of yours for one, since Claude can start a script. Where Claude itself
changes a value, the conversation shows you the line with the old value and the new one. Two ways show
you nothing: a Claude that a script started changes a value, or somebody who may run commands on your
computer, Claude among them, writes the file. `/orchestra:do config` always prints what is in force.

## Changing a value of the project

Edit `.claude/orchestra/config.json` in the project and commit it. `/orchestra:do config set=...`
changes it too, but for `reviewFixRounds`, which it writes into your own file. It indents the file by
two spaces, so a project that formats its JSON may reformat it after a change. The dot in a name such as `land.steps` is a part of the name:

```json
{
  "gate": "npm ci && npm test",
  "land.steps": [{ "command": "npm ci", "paths": ["package-lock.json"] }],
  "tree.setup": "npm ci"
}
```

A path pattern is read from the top of the repository. `*` stands for any characters within one folder or file name, `?`
for one, and `**` for any folders, or none; at the end of a pattern, `**` stands for everything below. A pattern behind `!`
takes paths out of what the others in its list match, as `!docs/**` does behind `**`. A list with none but such patterns
matches nothing. A pattern that holds `{` or `[` is refused: write `src/**/*.ts` and `src/**/*.tsx` for `src/**/*.{ts,tsx}`,
and `*` for a folder whose name holds such a character.

### How the project's commands run

None of these commands runs before you have said yes to it. There are three ways:

- **With your own words.** Where your request names a command as it stands and says yes to it, that yes counts.
- **With your yes to a work that goes by a plan.** Where the project's file leaves out `gate` or `tree.setup`, Claude names
  the command it found for each before the work begins or in the approval of the plan, and beside them each command the file
  holds that you have not said yes to yet. Your yes covers all of them, and you can strike one out. Claude then saves them
  in `.claude/orchestra/config.json` and commits that file alone on the session's Git branch. Where Git ignores the file it
  is written and not committed.
- **In a dialog.** Before a command runs that has no yes, orchestra shows it to you, together with every other one in the
  file that has none. One that Claude enters by itself during a session is shown at once while you are there. After your
  yes, or at once where the command has it already, the file is committed as above.

The yes counts for this folder and for a command as it stands, so one that was changed is shown to you again. The
conversation shows you each yes that Claude notes for you. To take one back, delete its file in
[`policies/`](state.md#beside-the-works), or tell Claude. A no in the dialog counts for the conversation. A script cannot say
yes for you.

Each runs through `sh`, on Windows through the `bash` of Git for Windows, and in Claude Code's sandbox where that is on.
The commands orchestra runs for itself, such as those of Git, run outside the sandbox, and so do
[the project's Git hooks](#the-projects-git-hooks-in-a-landing-and-an-undo).

- `tree.setup` runs in each new copy of the project for an agent, before the agent begins, for ten minutes at most. Where
  it fails the agent begins all the same, and Claude is told. Where an install makes the project's Git hooks, as with
  husky, let `tree.setup` run that install: otherwise no hook checks the commits an agent makes itself. A file that the
  command adds to Git's index, as `git add` does, goes into the agent's next commit and lands with its work.
- `land.steps` run where a change is entered by `land`, so in a work that goes by a plan: in the agent's copy at a
  landing, each where one of its patterns matches a changed file. What they
  change lands with the work. Where one ends with another exit code than 0, nothing lands. For a small change that
  Claude makes itself they run in your own folder, with your uncommitted changes in it, once the change is in a Git
  commit. That commit stays where one of them fails. Claude is told which files a command changed and commits those that
  belong to the change. A file in which you had a change of your own before is not named to it, though a command may
  have changed that file too.
- `gate` runs in your folder, with the changes in it that were in no Git commit before the work began. While other files
  are in no commit it does not run, unless you agree. One command alone runs at each call. Of a list, each
  runs where one of its patterns matches a file that landed, or was taken back, since that command last ended with 0. In a
  work without a plan nothing lands, and the files changed since the session began count in their place.

`land.steps` and `gate` have no time limit. For an agent's work, what `tree.setup` and `land.steps` install
stands in the agent's copy alone. So an install that your check needs belongs in `gate` as well.

An agent's copy holds what is in Git. A file that Git ignores, such as `.env`, is copied into it only where the file
`.worktreeinclude` in the project's top folder names it, with patterns as in a `.gitignore`. [Claude Code's
page](https://code.claude.com/docs/en/worktrees#copy-gitignored-files-into-worktrees) has an example.

[The schema](../schema/config.schema.json) describes both files for an editor.

## The project's Git hooks in a landing and an undo

A landing makes its merge in the agent's copy of the project, with no Git branch checked out there, and your folder
then follows. So a hook that asks for the branch's name gets none, and `post-merge` runs in the copy and again in your
folder. Where `core.hooksPath` names a folder that the copy lacks, as husky's `.husky/_`, the one in your folder is
used. A hook that needs the project's packages may need `tree.setup` to install them in the copy.

An undo makes its commit in a fresh copy of the project, with no Git branch checked out and no packages installed. Git runs
`prepare-commit-msg` and `post-commit` there, and `post-merge` in your folder.

Where Claude Code's sandbox is on, these hooks still run outside it, with all the rights you have.

## What every agent is told

A project tells orchestra's agents what holds in it, such as its goals and its conventions, in the file
`.claude/orchestra/goals.md`. It is optional. Each agent orchestra sends out in the project reads the whole of
it, except one that looks for a single harm, and so does Claude where it builds by itself. Keep it to 5,400
bytes at most, about 2,000 tokens.

## Checklists of your own

In a work that goes by a plan, each agent that checks a part works through lists of questions. Orchestra brings its own, in
[`checklists/`](../checklists). A project adds what only it can know, such as the words its texts use or a rule of its
trade: one file for each list in `.claude/orchestra/checklists/`, committed with the project, such as `club-words.md`:

```markdown
---
applies: ["pages/**", "mails/**/*.md"]
perspective: [words]
---

# Words of the club

1. Is a member called "member" everywhere, and never "user"?
2. Does every date have the day first, as in "3 May"?
```

- `applies` says for which files the list holds, by [path patterns](#changing-a-value-of-the-project). In place of them it
  takes `always`, or `face` for whatever a person sees.
- `perspective` says who reads by it, one or more of these: `code` for faults in code and data, `words` for texts, `intent`
  for what was asked, `proof` for tests and evidence, and `exercise` for whoever uses the result.
- An agent that builds or repairs gets a list too, where a pattern in it matches one of its files.

Two lists of orchestra's, `accessibility` and `cost`, wait until a file of that name in this folder says by `applies` for which
files they hold. A file `data.md` there says the same of `data`, which otherwise holds everywhere, and a part that writes to
those files is checked by two agents and tried out before it lands. Whoever uses or looks at a part that people see goes
through `accessibility` without such a file too. `/orchestra:do doctor` names each list whose header cannot be used, with
the reason.

## What Claude reads without asking you

Claude Code asks you before Claude reads a file outside your project. For a `Read`, `Grep` or `Glob` of the conversation
in what is orchestra's own, orchestra answers that question with yes, in every conversation:

- the folder of the plugin, with its pages and its code;
- `my-settings.json`;
- what orchestra keeps for this project: the folder of each of its works, an ended one's too, with the pictures and the
  files its agents made.

What it keeps for another project, and every other file, is asked about as before. A permission rule of yours, such as
`Read(~/.local/share/orchestra/**)`, on macOS `Read(~/Library/Application Support/orchestra/**)`, under `deny` or `ask`,
comes before this. The pictures and the agents' files lie in the cache root, which needs a rule of its own:
[the page on the files](state.md#where-the-files-are) names both folders for each system. Orchestra writes nothing into
your settings for it.

## Your permission rules in an agent's copy

A `Read` or `Edit` rule of yours that denies a file, or asks about it, holds in an agent's own copy of the project too. A
rule written relative, such as `Read(./.env)`, does, and so does one that names your folder, such as
`Read(~/shop/.env)`: when an agent uses `Read`, `Edit`, `Write` or `NotebookEdit` on the copy, or `Grep` on that one
file, orchestra asks Claude Code what your rules say of the file itself.

Two ways stay open for a rule that names a file by one certain folder, such as `Read(~/shop/.env)`: an agent's shell can
read the copy, and a `Grep` over the folder the copy lies in shows its lines. A rule written `//**/<name>`, such as
`Read(//**/.env)`, holds in every copy, and closes both.

A `Read` rule keeps an agent's `Edit` and `Write` from the file as well. It does not stop a landing that changes the file,
as after an install that a shell command made. For a file that has to stay untouched, add an `Edit` rule for the same path.

## Passing a refusal

Orchestra refuses some calls by rule, and each refusal says why. Where one is wrong for once, there are two ways past it,
and each pass is a line in the work's log:

- `/orchestra:do override reason="<why>"` passes the next refusal of a call of Claude's own or of yours, once. Claude can
  call it too, and the conversation then shows you the refusal and the reason. It passes none of an agent's.
- `/orchestra:do unchecked` passes each of them in this session, an agent's too, until you type
  `/orchestra:do unchecked state=off`, clear or leave the conversation, or close Claude Code. Claude cannot call it.

These refusals can be passed:

- an agent sent out without its order, or as another type than its order says;
- an order for a file the agent may not change, or for one that another agent's order names and whose work has not landed;
- an order to build while a reader still goes through the requirements, or while you are asked about one of them that the
  part has to meet;
- a change of Claude's own in the project's main folder while the session works in a linked Git worktree;
- a shell command that on Windows starts Python with nothing to run or `cat` with no file, that holds backticks in double
  quotes, that prints every environment variable, or that throws away uncommitted changes or commits, as
  `git reset --hard`, `git restore .`, `git checkout -f`, `git clean` and a forced push do, or that sets them aside with
  `git stash`, whose one list your folder and every agent's copy of the project share;
- the landing of an agent's work that nobody has read as it is now, or on which an important finding is open, of which
  nothing is wanted any more, or whose newest report Claude sent back;
- a message to an agent that built a part, on small findings alone, once it has made its first repair;
- sending an agent to read work while the project's own check, or a check that the work's agent ran, has not passed, or to
  read a change that Claude made itself and has not tried out yet;
- the reading of a repair of Claude's own while somebody still has to read the repair before it;
- the project's own check while files are in no Git commit, as where a change of yours is to stay as it is;
- a push of the work's Git branch while the project's own check has not passed on its newest commit;
- a page for questions that could be asked in the dialog;
- an agent's change of a file that another agent holds, by `unchecked` alone.

One refusal is passed by neither of the two: that of a command, or of a script Claude writes, that has a browser compute on
the graphics card, as `--enable-gpu` or `--use-angle=vulkan` does. A fault of the card's driver can bring down your whole
computer. Where your project needs the card, as a game does, Claude asks you in a dialog, and your yes there holds for this
work.

Every other refusal stands, such as one by your own permission rules, of an agent's change outside its places, of an agent
that publishes, and of a landing over changes of yours that are in no Git commit.

## Calling orchestra from a script

`claude -p "/orchestra:do <operation> <field>=<value>"` runs one operation and ends with

- 0 where the operation ran;
- 1 where it was refused or did not finish, and the output says why;
- 2 where the call was written wrongly, and nothing was changed.

Where orchestra did not load, Claude reads the line as a prompt, and that can end with 0 too. The line
`/orchestra:do no-such-operation` ends with 2 only where it did load.

`/orchestra:do begin` ends with 0 also where no work waits, or where several do and none was taken. So a
script names the work, as in `/orchestra:do begin work=shop`, which ends with 1 where that one is not there.

A script makes all its calls in one conversation, since orchestra refuses a change from a second one while
the first one's session is open. Give the first call `--session-id` with a new UUID and each later one
`--resume` with the same.

Windows PowerShell 5.1 takes the double quotes out of what it hands to a program, so write each as `\"`
there, and each single quote inside single quotes twice:

```powershell
claude -p '/orchestra:do config set=''{\"gate\":\"npm test\"}'''
```

## Which value counts

The first of these that holds one:

1. what you said for this session alone, as `rulings.jsonl` of the work holds it;
2. what you said for this work alone, from the same file;
3. the project's file;
4. your own file;
5. the default, which for `usageStopPercent` depends on your plan. Orchestra asks Claude Code for it once while it
   is loaded, and where no answer comes within 5 seconds 80 holds.

The project's file counts for the project's entries and for `reviewFixRounds` alone, so a repository
you cloned can change nothing else you chose. An entry in the wrong file and a name orchestra does
not know change nothing, and `/orchestra:status full` names them. Where a value is not allowed, it alone
does not count and the next of these does; where a whole file cannot be read, none of its values counts.
Orchestra names both in its next reply.

## The virus scanner of Windows

The virus scanner looks at files as they are written and opened, and at programs as they start. So several agents at
once, each with its own copy of the project and its packages, make it work hard, and everything gets slower. Orchestra
takes each copy away as soon as its work has landed, and it never changes a setting of the scanner. What helps is to keep
your projects and the caches of your package managers on a **Dev Drive**: there Microsoft Defender scans a file only after
it was opened, in its performance mode, which Microsoft calls a secure alternative to folder exclusions. A Dev Drive
needs Windows 11, at least 50 GB of free space and an administrator, and the drive `C:` cannot become one.
[Microsoft's page](https://learn.microsoft.com/en-us/windows/dev-drive/) shows how to make one.
