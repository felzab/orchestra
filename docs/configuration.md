# The settings

You need to set nothing: each setting has a default. To change one, type `/orchestra:setup`.

## The settings

The last column says whose a setting is. `person`: it is yours and holds in every project on this computer. `project`: it
holds for everybody who works on the project, and stands in a file of it.

| Setting | What it decides | Values | Default | Whose |
| --- | --- | --- | --- | --- |
| `usageStopPercent` | The share of your weekly limit, in percent, at which orchestra begins nothing new. [More on it](#the-weekly-stop) | a whole number from 1 to 100 | `80`, and 95 on the plan Ultra | `person` |
| `faultReports` | What happens where orchestra itself has a fault. `show-first`: you are told in one line, with the command that writes a report. It becomes public on GitHub, under your name, only if you send it. `never`: you are only told of the fault | `show-first`, `never` | `show-first` | `person` |
| `publishPages` | Whether a page with questions to you is put on your Claude account, where your phone can open it. [What is stored there](safety.md#what-leaves-your-computer). `ask`: you are asked each time. `never`: it stays a file on this computer | `always`, `ask`, `never` | `never` | `person` |
| `thoroughness` | [How thoroughly work is checked](start.md#how-thoroughly-it-is-checked) where you say nothing else. `auto`: Claude chooses. `thorough`: even a change of a few words is checked | `auto`, `simple`, `thorough` | `auto` | `person` |
| `agentModel` | The Claude model of the agents that check. Choose another than `opus` where your account may not use it | `opus`, `sonnet`, `haiku`, `fable` | `opus` | `person` |
| `gate` | [The project's own check](#the-projects-own-check), such as its tests, which has to pass before a work ends | a command | none | `project` |

## Change a setting

**By `/orchestra:setup`.** Alone it asks up to five questions, one for each setting of yours, and marks the answers in force.
Behind it you can also say what you want, as in `/orchestra:setup stop at 90 percent`. Claude then names the old value and the
new one.

**By a word to Claude,** in a conversation in which orchestra works. The weekly stop can also be set for one work alone: say
"for this work", and it comes before your setting.

**By hand.** Yours stand in `my-settings.json` in [orchestra's folder](state.md#where-the-files-are), and the project's in
`.claude/orchestra/config.json` in the project. Name only what differs from the default:

```json
{
  "usageStopPercent": 90,
  "publishPages": "always"
}
```

A setting in the wrong one of the two files changes nothing, so a project you downloaded can change none of yours. A value that
is not allowed does not count, and orchestra names it. An editor finds the allowed values in
[the schema](../schema/config.schema.json), a description of both files.

## The weekly stop

Your Claude plan has a weekly limit. A little before it orchestra begins nothing new, so that nothing breaks off in the
middle. [What happens then](start.md#when-your-week-runs-low)

- Until you choose a figure, orchestra asks Claude Code which plan you have. Where no answer comes, 80 holds.
- 100 means to the limit itself. Where usage credits, which you pay for on top, are switched on for your account, orchestra
  asks before a work goes on with them.
- Where your account shows no weekly limit, as with an API key, by which you pay for what you use, nothing stops by
  itself.

## The project's own check

A project can have a command that says whether all is well, such as its tests. It stands in `.claude/orchestra/config.json`:

```json
{
  "gate": "npm ci && npm test"
}
```

- **It runs only after your yes** in a dialog that shows it as it stands. The yes counts for this folder and until the command
  is changed; to take it back, delete its entry in [`approvals.json`](state.md#where-the-files-are). After a no the work ends
  without it, and Claude tells you so.
- **It runs with your rights** in your folder, on Windows through the Bash of Git for Windows, and in Claude Code's
  [sandbox](https://code.claude.com/docs/en/sandboxing) where that is on. A permission rule of yours that forbids the command
  counts here too. It has no time limit.
- **It judges the last commit,** the newest state that Git keeps. Claude first commits what belongs to the work. Files of
  yours that are in no commit stay as they are, and the check runs with them in the folder. A push of the work, which
  sends it to the project's Git server, waits until the check has passed.

## Files that Claude may read

Claude Code asks you before Claude reads a file outside your project. For what is orchestra's own, orchestra answers with
yes: its pages and its code, your settings, and its notes on this project. A permission rule of yours that denies it or has
Claude ask comes first.

Each agent that checks works in a copy of the project. [`Read` and `Edit` rules](https://code.claude.com/docs/en/permissions#read-and-edit)
by which you deny Claude a file hold in that copy too, for Claude's file tools and for `cat`. Another command can get round a
rule that names the file in one certain folder, such as `Read(~/shop/.env)`. Write `Read(//**/.env)`, and it holds in every
copy.

The copy holds what Git keeps. If the check needs a file that Git ignores, name it in a file `.worktreeinclude` in the
project's top folder. [Claude Code's page](https://code.claude.com/docs/en/worktrees#copy-gitignored-files-into-worktrees)
has an example.

## The virus scanner of Windows

The scanner looks at files as they are written and opened, and at programs as they start. So several agents at once, each
with its own copy of the project and its packages, give it much to do, and everything gets slower. Orchestra takes the
copies of its checks away once a work ends, and never changes a setting of the scanner.

What helps is to keep your projects and the caches of your package managers on a **Dev Drive**. There Microsoft Defender
lets a file open at once and scans it afterwards. By Microsoft's word that is faster and protects less than the usual scan,
but far better than leaving folders out of it. A Dev Drive needs Windows 11, at least 50 GB of free space and an
administrator, and the drive `C:` cannot become one.
[Microsoft's page](https://learn.microsoft.com/en-us/windows/dev-drive/) shows how to make one.
