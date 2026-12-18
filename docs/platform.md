# What Claude Code really does

Orchestra 1.0, which is being built, rests on claims about Claude Code: that an event carries a
field, that a call works on Windows, that a setting is read from one file and not from another. This
page records what happened when each claim was tried, so that whoever builds on one knows whether it
was seen or only read. It describes no feature of the release you can install today; that is
[the usage guide](usage.md).

**How to read it.**

- Each claim is tried by one **drive**, which has a number from D1 on. Most drives use the **probe**,
  a small plugin made for these trials and shipped nowhere.
- A verdict rests on an exit code or on a file the probe wrote, never on what the model said. Some
  drives need a person at the desktop app or a phone. The maintainer made those in one **sitting**;
  there the command is the step that was taken, and the verdict is what was seen.
- There are three verdicts:
  - **holds**: every part of the claim was seen. A drive that only records reads "holds" once the
    recording is made.
  - **refuted**: at least one part was tried and did not happen, and the cell names the fallback now
    in force.
  - **not drivable**: it could not be tried, and the cell says why. Where no part could be tried, the
    command is "none".
- A row whose parts ended differently takes the worst verdict: refuted before not drivable, and not
  drivable before holds. The cell names each part that does not hold, with that part's own verdict.
- "Recorded:" in a claim opens a measurement or an open question. It is answered, and never makes a
  row refuted.
- A part that could not be tried yet says "waits for" and what it waits for, in the verdict's cell.
  Only these may wait: D76 as a whole, D80's run from `main`, and the parts of D13, D70, D74 and D86
  that need the sitting.
- [One check](../checks/platform.check.ts) fails while a drive has no row, an empty cell or another
  verdict than these, while any other row waits, and while a place on this page is still marked as
  open.

## The verdict on the runtime

The whole program of 1.0 is meant to be one mod: TypeScript files that Claude Code loads itself, with
no Python and nothing to install. Eight drives decide whether that stands.

| Condition | Drives | What each drive showed | The fallback, if it fails | The fallback in force |
| --- | --- | --- | --- | --- |
| The program's files are written safely on a real disk, on Windows and Linux | D21, D23 | To be filled | The small records several conversations share move to `$.store`. If a session's own record is unsafe in files too, the runtime fails | To be filled |
| A folder is copied in acceptable time by some route a mod has | D22 | To be filled | In a folder without git, agents write in the folder itself, one at a time for each path, after a copy of each file is saved. The runtime stands | To be filled |
| Tests run in CI on three systems, and the lowest release the plugin needs installs there | D5, D6, D7 | To be filled | The checks that read files are run by hand in each session and before each release, not in CI | To be filled |
| The mod loads and works in a real headless session on macOS | D1, D33 | To be filled | None on macOS: the runtime fails. Where D33 fails only on Windows or Linux, that system's driven runs are made on the maintainer's machine. Where only D33's part on the token fails, the runtime's verdict does not change, and every hosted run stops until that is repaired | To be filled |

The closing line reads "stands", "stands with a fallback" or "fails", and is written once all eight
drives have their verdict.

**The runtime:** To be filled

## The releases of Claude Code

| What | Release | Where it comes from |
| --- | --- | --- |
| The lowest release the plugin needs | To be filled | D5 |
| In WSL, as found before the first drive there | To be filled | `claude --version` |
| In WSL, after an update, where one ran | To be filled | `claude --version` |

## The drives

| Drive | Claim | Where it was tried | Command | Exit code, or what was seen | Claude Code | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | The probe's mod loads on macOS, and its tool can be called | | | | | |
| D2 | Where Claude Code's built-in guard loads, it passes over none of the native events orchestra hooks, apart from `vcs.isolate` where managed settings hold a hook for worktrees. It loads in two places: in a session on a Team or Enterprise login, for which this row gives what the documentation says, and on a machine with a managed settings file, for which it gives which of the probe's handlers and tools still answer, once with the file as it is and once with `allowedMcpServers` in it set to an empty list | | | | | |
| D3 | A session started in the desktop app from a saved environment that names the probe in `CLAUDE_CODE_PLUGIN_DIRS` loads it, or a plain session loads it from the folder's `.claude/skills/`. The probe's command then runs in the desktop app, in the editor extension and from the phone over Remote Control. Beside an installed plugin of the same name, the app follows the order documented for a terminal. Recorded: how the phone reaches such a session | | | | | |
| D4 | `modules` in `hooks/hooks.json` can name `../mod/index.ts`: the mod loads, and `claude plugin validate --strict` accepts that form | | | | | |
| D5 | The lowest release that holds every surface listed below, and whose `claude plugin validate --strict` accepts a mod of two files under `../mod`, one importing the other with its `.ts` ending, installs on hosted runners of three systems. The latest release accepts that mod there too. Recorded: what `claude plugin validate --strict` reads, at both releases, at a root that holds both a marketplace file and a plugin manifest | | | | | |
| D6 | `claude plugin test`, and a headless call of the probe's command with no model call, run on hosted runners of three systems with no sign-in | | | | | |
| D7 | `claude plugin test` leaves `*.check.ts` files alone, and `node --test "checks/**/*.check.ts"` runs them with nothing installed. Recorded: the exit code where the pattern matches no file | | | | | |
| D8 | An agent's `effort` can be set on the `Agent` call by a `tool.call` handler or, where that is refused, through `turn.step` | | | | | |
| D9 | An `agent.spawn` handler can set `cwd`, so that an agent runs in a folder the program made. Its edits there draw no permission prompt in default and accept-edits mode. The program reads each documented form of a deny rule, from each settings scope, as Claude Code does. Recorded: which of those rules match in that folder, and whether a call answers "is this path denied" | | | | | |
| D10 | An `agent.spawn` handler can refuse to continue an agent that is past its limit of rounds | | | | | |
| D11 | A handler reads the person's answer to the ask tool from `await next(e)` | | | | | |
| D12 | `turn.complete` carries an API error, and `session.end` arrives with the reason `clear` | | | | | |
| D13 | `$.session.compact()` and `$.session.usage()` work in a live session, `session.measure` is raised when a usage window moves by a point, and a change of account can be told, in the desktop app and in a terminal. Recorded: which windows an account reports; what `$.session.identity()` answers; what `$.session.usage()` gives under an API key; whether one account's reset time is the same at two readings; the steps of the app's account menu in its own words; what the change does to an open session, to the configuration folder and to what a new session finds; which call from Windows reaches `claude auth status` in WSL, which of its fields names the account, and how many seconds a stopped WSL takes to answer | | | | | |
| D14 | A tool a mod registers draws no permission prompt in any mode, the tool list in an agent's definition gives exactly those tools, and the model cannot issue a mod's command itself | | | | | |
| D15 | `tool.offer` withholds the tools from a conversation, and offers them once a command page is typed. Recorded: the tokens the plugin adds to a plain chat | | | | | |
| D16 | An agent reads the guide files again after its own compaction, as its definition says | | | | | |
| D17 | A step longer than ten minutes runs to its end through `$.process.spawn` | | | | | |
| D18 | The `exitCode` a mod's command returns is the exit code of the headless run | | | | | |
| D19 | `$.mcp.call` reaches a connected server, and the mod can learn that server's name as the person chose it and as the server reports it | | | | | |
| D20 | Where a second hook rewrites the same `Agent` call, the mismatch is seen at `agent.spawn` | | | | | |
| D21 | Files written through `$.fs` are safe on a real disk: a rename over a file a reader holds open, two processes writing with `ifVersion`, twenty writers of one segment, a torn line, and a file of 4 MiB | | | | | |
| D22 | A folder of 378 MB is copied within a minute through `$.fs`, or through `robocopy` or `cp -R`. Recorded: which is faster, and by how much | | | | | |
| D23 | Every spelling of a path on a real disk resolves to one path: links, the long-path prefix, the drive's form, upper and lower case | | | | | |
| D24 | `worktree.baseRef: "head"` is honoured from `.claude/settings.local.json`, and `.git/info/exclude` hides the worktree folder and that settings file | | | | | |
| D25 | A browser renders a local page headless to a picture of a given width, within a time limit. Recorded: the flags, and whether a headless run can hang | | | | | |
| D26 | Recorded: what an install from a local marketplace copies into the plugin cache | | | | | |
| D27 | Recorded: what the third dispatch returns where `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` is 2 | | | | | |
| D28 | Recorded: the wall time orchestra 0.5.3 adds to each tool call, as [the baseline](#the-baseline) gives it | | | | | |
| D29 | Recorded: a real payload of every event orchestra uses, and what `$.session.send` and `$.session.version` answer | | | | | |
| D30 | Each model alias resolves to a model on Amazon Bedrock, on Google Cloud's Agent Platform (Vertex) and on Microsoft Foundry | nowhere | none | Documentation only: every alias names a model on all three, and on Amazon Bedrock `sonnet` names the older Sonnet 4.5 ([Model aliases](https://code.claude.com/docs/en/model-config)). Each alias and the three passages below | none; the pages were read on 2026-12-18 | not drivable: no login with any of the three providers was available |
| D31 | A plain folder can have a private history: a git directory outside the folder, a first commit, a worktree given to an agent, a merge checked out into the folder, and an undo, with no `.git` left in the folder. Recorded: the time the first commit takes | | | | | |
| D32 | A handler can open the program's own dialog with `$.ui.ask`, run `gh` through `$.process` to list issues, create one and add a reaction, and send a notification to the phone. A stand-in for `gh` records the calls, so no real issue is made | | | | | |
| D33 | A real headless session, one turn with one tool call, runs on hosted Windows, macOS and Linux runners signed in by the CI token alone. `drives.yml` starts from a push to `drive/**`, and a pull request's run cannot read the token | | | | | |
| D34 | An agent whose definition names `model` and `effort` runs on those and not on the session's, where the call names neither. A full model id is accepted in place of an alias, on the `Agent` call or from an `agent.spawn` handler | | | | | |
| D35 | A plugin loads with no option required and some without a default, the values reach `register(on, options)`, and a handler can write the plugin's own option with `$.config.set`. Recorded: whether it can set an option back to not set, and what `/config` and `claude plugin configure` show for one that is not set | | | | | |
| D36 | The program can tell whether a session can publish pages, by the page tools in `$.tool.list()` and in a subagent's tools, and they are absent in a headless run | | | | | |
| D38 | A tap on a published page sends its text with `sendToClaude`, and the local session that published it receives it word for word. Recorded: what `canSendToClaude()` answers in each kind of session, the consent asked at the first write, what happens above 4 KiB, and which event carries the text to the mod | | | | | |
| D39 | `SendUserFile` over Remote Control puts a local page file on the phone, for an account that cannot publish pages | | | | | |
| D40 | Every surface draws the `preview` of an option in the ask tool. Recorded: how many columns a fenced block holds on the phone before it wraps | | | | | |
| D41 | `tool.check` on `Bash` and `PowerShell` carries a subagent's id, the command and `isReadOnly`, and a denial reaches the agent with its reason. Recorded: which of twenty sample commands Claude Code reports as read-only | | | | | |
| D42 | A published page keeps its marks over a reload in the browser's own storage, copies to the clipboard or selects the text where copying is refused, and can be published again to the same link | | | | | |
| D43 | A live view runs in a sandboxed frame inside a published page | | | | | |
| D44 | Recorded: in which permission modes Claude Code asks before it publishes a page that declares the `comments` capability, whether it asks again when the page is published again, and whether it asks in a turn that an agent's return started | | | | | |
| D45 | A subagent can call the tools a mod registers, in the background and in the foreground | | | | | |
| D46 | Two to four pictures sent into the conversation stay on the screen while the ask dialog is open beside them, and can be enlarged, on the phone and in the desktop app | | | | | |
| D50 | A mod loads in the session that `claude plugin eval` runs, the arm without the plugin runs too, a grader marked for the arm with the plugin shows as not scored in the other, and the JSON holds the difference. Recorded: each arm's cost, an early comparison of orchestra 0.5.3 with plain Claude Code, and the same case on 0.5.3 with the guide pages drafted for 1.0 added | | | | | |
| D51 | `claude plugin validate --strict --json` names the commands and tools a mod registers under `provides`, and `--strict` fails on a misspelt `disable-model-invocation`. Recorded: the fields `gatingHooks`, `modules` and `hosts`, at the lowest release and at the latest | | | | | |
| D52 | `claude plugin details` runs with no sign-in. Recorded: its always-on figure with and without `disable-model-invocation`, beside D15's, and whether a mod's commands and tools appear | | | | | |
| D53 | `/doctor prompt-audit <path>` runs headless on a path outside `.claude/` and changes no file, on orchestra 0.5.3's skills and on copies of its agent definitions and of the pages drafted for 1.0. Recorded: which pages it read, what it found in each, and the usage each run takes | | | | | |
| D60 | An agent in a worktree or a copy reads a file in orchestra's own data folder, which lies outside the project, by its absolute path, with no permission prompt in any mode | | | | | |
| D61 | The program can tell that a session is in plan mode | | | | | |
| D63 | Two agents that write documents into orchestra's own data folder, which has no git, each work in their own tree, and the work of both is landed there | | | | | |
| D64 | The tokens that ten requirement lines add to an agent's brief fit the room a brief has | | | | | |
| D70 | In a terminal, `$.session.load({ messages: [] })` called from a timer clears the conversation after the turn has ended, `session.end` fires with `clear`, the session's lease is released, and `$.prompt.submit` starts the next turn. Recorded: whether the call rejects in a headless run, and what becomes of a background agent and of what was allowed for the session | | | | | |
| D71 | In the desktop app and in the editor extension, `$.session.load` rejects, as documented, and `$.command.run({ command: 'clear' })` clears the conversation. Recorded: what the app's list shows afterwards | | | | | |
| D72 | From the phone over Remote Control, `/clear` and then the probe's command can be typed. A yes in a dialog clears the conversation as D70 or D71 does, with the phone still connected, and the reply before the dialog can still be read while it is open | | | | | |
| D73 | `$.session.compact` can be told, when a session has ended, to keep nothing but the person's last words. Recorded: the tokens before and after, and what comes back | | | | | |
| D74 | A `$.clock` timer set to a given time fires in an idle session, and after the machine slept, and `$.prompt.submit` runs from it. `session.measure` is raised in an idle session when the weekly window resets | | | | | |
| D75 | A mod can set the session's title, by the command `rename` or by `sessionTitle`, and reads it back in the next prompt's `session_title`. The title shows in the desktop app's list, and one the person typed can be told from it and is left as it is. Recorded: whether a command the mod serves raises `classic.UserPromptSubmit`, which title a conversation has after a clear, whether the title shows in the editor extension, and what the app's own `set_session_title` and `get_session` do and show | | | | | |
| D76 | Recorded: the tokens and minutes from `/orchestra:start` to the first dispatch of a planned session, against 126,394 tokens and 4.8 minutes in 0.5.3 | none yet | none yet | none yet | none yet | waits for the first build of 1.0 that holds `/orchestra:start`, since that is what it measures |
| D77 | A mod that answers `{ path, vcs }` to `vcs.isolate` has the subagent run in that folder, with its edits held inside, where the subagent was dispatched with `isolation: "worktree"`. This works with git and in a plain folder, and a handler that does not answer leaves other agents' worktrees as they were. Recorded: what `vcs.status` and `vcs.release` are asked at the agent's end | | | | | |
| D78 | In a run no person watches, the ask tool and a mod's `$.ui.ask` can each be answered by a permission-prompt tool named on the command line or by a script on the Agent SDK's `canUseTool`. Recorded: which of the two answers which dialog | | | | | |
| D79 | A documented form asks for a headless run that is not a bare one, a probe command asked for an exit code that only the mod returns says whether the mod loaded, and the folder Claude Code makes under `projects/` is named by a rule from the session's path. Recorded: whether a mod loads in a bare run | | | | | |
| D80 | A pushed `drive/**` branch whose `drives.yml` was altered reads no token before the maintainer approves the run. A run from a branch other than `main` is refused the `watch` environment, and one from `main` reads it with no approval. The repository's deny rules refuse an agent the `gh api` call that approves a waiting run, in each shell tool | | | | | |
| D81 | A recursive removal through `$.fs` of a folder that holds a Windows junction leaves the files of the junction's target. Recorded: what `robocopy` copies through a junction with and without `/XJ` | | | | | |
| D82 | The text a mod's command prints enters neither the model's context nor the transcript, and the model receives the whole of a registered tool's result of 2,000 lines | | | | | |
| D83 | The compaction window is honoured from `.claude/settings.local.json`, also by a session that was already running when it was written | | | | | |
| D84 | Where the main conversation runs in a linked worktree, a subagent's worktree branches from that worktree's head, and Claude Code refuses a write to the main checkout | | | | | |
| D85 | Recorded: whether the mod loads and where its files lie in a desktop session in WSL and in one over SSH; what plan mode, `dontAsk` mode and the sandbox refuse; and whether the mod loads in a cloud session | | | | | |
| D86 | A `pull_request.closed` event with `outcome: "merged"` arrives at `session.receive` in a session that subscribed to the pull request | | | | | |
| D87 | A mod can stop a running subagent | | | | | |
| D88 | `.worktreeinclude` reaches a subagent's worktree, and a command the program runs in a new worktree ends before the agent's first turn | | | | | |
| D89 | On the person's own yes, a session in the desktop app opens the next one with the app's `start_session`. The title given shows in the app's list, the mod's handler makes the new session begin as if the command had been typed, and the ended session stays in the list. Recorded: what the app does on a yes given in a dialog, whether a session can read the name of its saved environment, and the tokens of the ended session's last turn | | | | | |
| D90 | With the phone attached over Remote Control, the next session is opened by `start_session` or by Remote Control's own route. It loads the plugin and runs its command, and the ended session stays in the phone's list. Recorded: whether `start_session` works from a session the person opened and from one that another session opened, and what the phone shows of a session the app proposes | | | | | |
| D91 | A `tool.call` handler on `Bash` can put `timeout <seconds>` in front of each program that walks files, and leaves every other command as it is. A search that would run on then ends with exit code 124 and leaves no process, and one added line names the setting, also where the search is piped. Permission rules match as before, and `timeout` is the coreutils program in Git Bash and in WSL. The same handler refuses the six kinds of command listed below, and lets each one's near miss run. Recorded: what the Bash tool itself does with the same slow search, whether the event carries the call's working folder, at what length a command's text is cut short, and whether a hosted macOS runner has `timeout` | | | | | |

## Detail beneath the table

A drive tried in several places, or with several parts, has its detail here.

### D2

**What the documentation says**, as read on 2026-12-18. The guard loads on a machine with managed
settings or a `managed-mcp.json` file, and in a session on a `/login` of a Team or Enterprise plan
([Know what happens by default](https://code.claude.com/docs/en/plugins/mods/admin)). There, "a hook
that a user's mod registers on an event in this table doesn't run by default"
([Know which hooks of a user's mod don't run](https://code.claude.com/docs/en/plugins/mods/admin)),
and the table holds:

- every `classic.<Event>`, so also `classic.UserPromptSubmit`, the one orchestra uses, for a
  session's title. Where the guard loads, orchestra sets no title;
- `prompt.compose`, `prompt.section`, `prompt.context`, `prompt.attachment`, `skill.prompt`,
  `attribution.text`, `telemetry.log`, `session.compact`, `settings.read`, and `session.append` for
  the doors `attachment`, `hook-context` and `compaction`. Orchestra hooks none of them.

The list is not closed: the page adds that the guard passes over a user's hooks "in some other cases".
By its [published source](https://github.com/anthropics/claude-code/tree/main/mods/sec-default) the
guard also refuses calls orchestra makes: a write of a settings file, `.claude/settings.local.json`
among them; `$.session.identity()`, which answers `deny`; and `$.tool.register`, where managed settings
hold `allowedMcpServers`, even as an empty list. Where they hold a `WorktreeCreate` or `WorktreeRemove`
hook, it also passes over `vcs.isolate`, `vcs.status` and `vcs.release`.

**What the probe showed under a managed settings file.** To be filled: each handler and tool that
answered, without `allowedMcpServers` and with it.

### D5

To be filled: what `claude plugin validate --strict` read, and whether it accepted the mod of two
files, on each system at the lowest release and at the latest.

### D9

To be filled: each form of a deny rule, in each settings scope it can come from.

### D13

To be filled: each change of account, in the desktop app and in a terminal.

### D14

To be filled: each permission mode.

### D21

To be filled: each of the five cases on Windows, in WSL and on the three hosted systems.

### D22

To be filled: each pair of timings on Windows and in WSL, with their ratio and its spread.

### D23

To be filled: each spelling on Windows, in WSL and on a hosted macOS runner.

### D25

To be filled: the browser, its flags and the picture's width in each place.

### D29

To be filled: each event, with the file that holds its payload.

### D30

What each alias names, by the table under
[Model aliases](https://code.claude.com/docs/en/model-config) and the section
[`default` model setting](https://code.claude.com/docs/en/model-config), as read on 2026-12-18:

| Alias | Amazon Bedrock | Google Cloud's Agent Platform (Vertex) | Microsoft Foundry |
| --- | --- | --- | --- |
| `opus` | Opus 5.5 | Opus 5.5 | Opus 5.5 |
| `sonnet` | Sonnet 4.5, or Sonnet 5 on the Mantle endpoint alone | Sonnet 5.5 | Sonnet 5.5 |
| `haiku` | Haiku 4.5 | Haiku 4.5 | Haiku 4.5 |
| `fable` | Fable 5.2 | Fable 5.2 | Fable 5.2 |
| `best` | as `opus` | as `opus` | as `opus` |
| `default` | Opus 5.5 | Opus 5.5 | Sonnet 5.5 |

Each provider's own page says:

- Amazon Bedrock, [Pin model versions](https://code.claude.com/docs/en/amazon-bedrock): "the `sonnet`
  alias resolves to Sonnet 4.5, or to Sonnet 5".
- Google Cloud's Agent Platform,
  [Pin model versions](https://code.claude.com/docs/en/google-vertex-ai): "the `sonnet` alias resolves
  to Sonnet 5.5".
- Microsoft Foundry, [Pin model versions](https://code.claude.com/docs/en/microsoft-foundry): "the
  `opus` alias on Microsoft Foundry resolves to Opus 5.5".

These values move with the release: before 2.1.332, `sonnet` was Sonnet 4.5 on the Agent Platform and
on Foundry too. That an alias resolves does not mean that the account may use the model.

### D33

To be filled: each hosted system's run, and the pull request's.

### D36

To be filled: the tools listed on each surface, and in a headless run.

### D40

To be filled: each surface.

### D41

To be filled: each of the twenty commands, with what Claude Code reports.

### D50

To be filled: each arm's scores and cost, the comparison with plain Claude Code, and the runs with
the guide pages.

### D51

To be filled: the four fields at each release.

### D60

To be filled: each permission mode on Windows and in WSL.

### D75

To be filled: each way to set a title, on each surface.

### D78

To be filled: each dialog with each host, on Windows and in WSL.

### D79

To be filled: the form every driven run uses, and the rule for the folder's name.

### D80

To be filled: each attempt, with the deny rules as they are written.

### D85

To be filled: each of the six cases.

### D91

The six kinds of command the handler refuses:

1. an interpreter with nothing to run, such as a bare `python`, which can wait for ever;
2. a command of more than 100 lines, which can reach the shell cut short;
3. a backtick inside a double-quoted string or an open heredoc, where the shell runs the text as a
   command;
4. an interactive flag, such as `git rebase -i`, which nobody can answer;
5. a command that prints the whole environment, which holds keys;
6. `git clean` and `git reset --hard` outside the agent's own tree, and every forced push, which lose
   work.

To be filled: each rewritten command, and each refused one with its near miss.

## Withdrawn drives

| Drive | What it would have tried | Why it is withdrawn |
| --- | --- | --- |
| D37 | A published page's own store | Withdrawn: orchestra does not use that store |
| D62 | A plan and its build in one conversation, with a compaction between them | Withdrawn: a build begins in a clean conversation, which D70 to D73 try |

No other number between D1 and D91 that is missing from the table was ever given to a drive.

## The surfaces orchestra uses

Every part of Claude Code that 1.0 builds on. The link's text is the heading to look under, or the
name to search for in the type declarations. The release is the first one the documentation or
the changelog names for that surface; an empty cell means that neither names one. The drive is the
one that tries it, and "none" means that no drive on this page does.

### Plugins and the command line

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| A mod, declared by `modules` in `hooks/hooks.json` | [Files](https://code.claude.com/docs/en/plugins/mods/reference) | 2.1.287 | D1, D4, D79 |
| `engines` in the manifest, which states the lowest release | [Fields](https://code.claude.com/docs/en/plugins/manifest-reference) | 2.1.323 | D5 |
| The plugin's options, `userConfig` | [User configuration](https://code.claude.com/docs/en/plugins/manifest-reference) | 2.1.83 | D35 |
| `options`, the fixed choices of one option | [Limit a field to fixed options](https://code.claude.com/docs/en/plugins/manifest-reference) | 2.1.271 | D35 |
| An install from a marketplace, and the copy it makes | [In-place and copied plugins](https://code.claude.com/docs/en/plugins/loading) | | D26 |
| `--plugin-dir` | [Flags that load a plugin for one session](https://code.claude.com/docs/en/plugins/cli-reference) | | D3 |
| `CLAUDE_CODE_PLUGIN_DIRS` | [Load plugins from an environment variable](https://code.claude.com/docs/en/plugins/create) | 2.1.280 | D3 |
| A plugin in a folder's `.claude/skills/`, and the order between plugins of one name | [Name conflicts](https://code.claude.com/docs/en/plugins/loading) | | D3 |
| `disable-model-invocation` on a command page | [Control who invokes a skill](https://code.claude.com/docs/en/skills) | | D51, D52 |
| `claude plugin validate --strict`, and `--json` | [plugin validate](https://code.claude.com/docs/en/plugins/cli-reference) | 2.1.259 for `--json`, 2.1.289 for both manifests at one root, 2.1.326 for `modules` and `provides`, 2.1.328 for `hosts` | D4, D5, D51 |
| `claude plugin test` | [plugin test](https://code.claude.com/docs/en/plugins/cli-reference) | | D6, D7 |
| `claude plugin eval` | [Command options](https://code.claude.com/docs/en/plugin-evals) | 2.1.269 | D50 |
| `claude plugin details` | [plugin details](https://code.claude.com/docs/en/plugins/cli-reference) | 2.1.139 | D52 |
| `claude plugin configure` | [plugin configure](https://code.claude.com/docs/en/plugins/cli-reference) | 2.1.285 | D35 |
| `/config`, `/plugin configure` and `claude plugin install --config`, by which a person changes an option | [/plugin in a session](https://code.claude.com/docs/en/plugins/cli-reference) | 2.1.269 for the rows in `/config` | D35 |
| Automatic updates of a plugin from a marketplace | [Which marketplaces and plugins auto-update](https://code.claude.com/docs/en/plugins/loading) | 2.0.70 for the switch of one marketplace | none |
| `allowManagedModsOnly` and `disableAllHooks`, which stop the mod | [Choose how much to allow](https://code.claude.com/docs/en/plugins/mods/admin) | 1.0.68 for `disableAllHooks` | none |
| `claude plugin tag --dry-run` | [plugin tag](https://code.claude.com/docs/en/plugins/cli-reference) | 2.1.118 | none |
| A headless run, `claude -p`, and a bare one, `--bare` | [Start faster with bare mode](https://code.claude.com/docs/en/headless) | 2.1.81 for `--bare` | D6, D33, D79 |
| The `exitCode` of a mod's command | [Set the exit code of a non-interactive run](https://code.claude.com/docs/en/plugins/mods/api) | | D18 |
| `--permission-prompt-tool` | [CLI flags](https://code.claude.com/docs/en/cli-reference) | | D78 |
| `--permission-prompts none`, which removes the ask tool | [Turn off permission prompts in unattended runs](https://code.claude.com/docs/en/headless) | 2.1.259 | none |
| `canUseTool` of the Agent SDK | [Handle clarifying questions](https://code.claude.com/docs/en/agent-sdk/user-input) | 1.0.59 | D78 |
| `claude setup-token` and `CLAUDE_CODE_OAUTH_TOKEN` | [Generate a long-lived token](https://code.claude.com/docs/en/authentication) | | D33, D80 |
| `/login`, and `claude auth status` | [Log in to Claude Code](https://code.claude.com/docs/en/authentication) | 2.1.41 for `claude auth status` | D13 |
| `/doctor prompt-audit` | [Check your setup with `/doctor`](https://code.claude.com/docs/en/skills) | 2.1.283 | D53 |
| `/claude-api harness-audit` | [Work on Claude API projects](https://code.claude.com/docs/en/skills) | 2.1.335 | none |
| The folder of a session's transcripts under `projects/` | [Where transcripts are stored](https://code.claude.com/docs/en/sessions) | | D79 |

### Events a mod handles

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| `tool.call` | [Guard or change a tool call](https://code.claude.com/docs/en/plugins/mods/events) | | D8, D11, D20, D91 |
| `tool.check` and `isReadOnly` | [Check whether a tool call is read-only](https://code.claude.com/docs/en/plugins/mods/events) | 2.1.304 for `isReadOnly` | D41 |
| `tool.offer` | [Send a changed tool list](https://code.claude.com/docs/en/plugins/mods/reference) | 2.1.331 | D15 |
| `agent.spawn` | [Subagent starts](https://code.claude.com/docs/en/plugins/mods/reference) | 2.1.299 for an agent that is continued | D9, D10, D20, D34 |
| `agent.report` | [`'agent.report'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D29 |
| `turn.step` | [Follow a turn](https://code.claude.com/docs/en/plugins/mods/events) | | D8 |
| `turn.complete` | [Follow a turn](https://code.claude.com/docs/en/plugins/mods/events) | | D12 |
| `prompt.submit` | [Rewrite or add to a prompt](https://code.claude.com/docs/en/plugins/mods/events) | | D89 |
| `command.run`, which answers a mod's command | [Add a command](https://code.claude.com/docs/en/plugins/mods/api) | | D6, D18, D82 |
| `session.start` | [`'session.start'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D29 |
| `session.end` | [`'session.end'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D12, D70 |
| `session.measure` | [`'session.measure'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D13, D74 |
| `session.receive` | [Send and receive messages between sessions](https://code.claude.com/docs/en/plugins/mods/api) | | D86 |
| `vcs.isolate`, `vcs.status` and `vcs.release` | [`'vcs.isolate'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D77 |
| `classic.UserPromptSubmit`, with `session_title` and `sessionTitle` | [UserPromptSubmit decision control](https://code.claude.com/docs/en/hooks) | 2.1.94 for `sessionTitle` | D75 |
| The built-in guard, which passes over some of these | [Know which hooks of a user's mod don't run](https://code.claude.com/docs/en/plugins/mods/admin) | | D2 |

### Calls a mod makes

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| `$.tool.register` | [Add a tool](https://code.claude.com/docs/en/plugins/mods/api) | | D1, D14, D45, D82 |
| `$.tool.list` | [`tool: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D36 |
| `$.command.register` | [Add a command](https://code.claude.com/docs/en/plugins/mods/api) | | D6, D14 |
| `$.command.run` | [`command: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D71, D75 |
| `$.prompt.submit` | [Start a turn from a background job](https://code.claude.com/docs/en/plugins/mods/api) | | D70, D74 |
| `$.fs`: `read`, `write`, `list`, `stat` and `exists` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | D21, D22, D23 |
| `$.fs`: `rename`, `copy` and `remove`, and `ifVersion` on a write | [`fs: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.333 | D21, D22, D81 |
| `$.store`, the fallback for small shared records | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | 2.1.333 for `ifVersion` | none |
| `$.process` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | D17, D32 |
| `$.mcp.call` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | D19 |
| `$.settings.read` | [Read all settings, one source, or one key](https://code.claude.com/docs/en/plugins/mods/api) | 2.1.304 for one key | D9 |
| `$.config.set` | [`config: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D35 |
| `$.clock` | [Run work in the background](https://code.claude.com/docs/en/plugins/mods/api) | | D74 |
| `$.ui.ask` | [Hold a tool call until the user decides](https://code.claude.com/docs/en/plugins/mods/events) | | D32, D78 |
| `$.ui.notify` | [`ui: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.295 | D32 |
| `$.session.usage` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | D13 |
| `$.session.identity` | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.299 | D13 |
| `$.session.version` | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D29 |
| `$.session.compact` | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D13, D73 |
| `$.session.load` | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.333 | D70, D71 |
| `$.session.send` | [Send and receive messages between sessions](https://code.claude.com/docs/en/plugins/mods/api) | | D29 |

### Agents, worktrees, settings and permissions

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| A plugin's agent definitions, with `model`, `effort`, `tools` and `maxTurns` | [Frontmatter fields in plugin agents](https://code.claude.com/docs/en/plugins/components) | 2.1.78 for `effort` and `maxTurns` | D14, D34 |
| `isolation: "worktree"` on the `Agent` call | [Isolate subagents with worktrees](https://code.claude.com/docs/en/worktrees) | 2.1.49 | D24, D77, D84 |
| `model` and `effort` on the `Agent` call | [Choose an effort level](https://code.claude.com/docs/en/sub-agents) | 2.1.72 for `model`, 2.1.292 for `effort` | D8, D20, D34 |
| Subagents in the background and in the foreground | [Run subagents in foreground or background](https://code.claude.com/docs/en/sub-agents) | 2.0.60 for the background | D45 |
| `SendMessage` to an agent, which continues it | [Resume subagents](https://code.claude.com/docs/en/sub-agents) | 2.1.77 | D10 |
| Stopping a running subagent, by a mod's call or by the `TaskStop` tool | [Tools reference](https://code.claude.com/docs/en/tools-reference) | | D87 |
| `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` | [Concurrent subagent limit](https://code.claude.com/docs/en/sub-agents) | 2.1.217 | D27 |
| A subagent's own compaction | [Auto-compaction](https://code.claude.com/docs/en/sub-agents) | | D16 |
| `worktree.baseRef` | [Choose the base branch](https://code.claude.com/docs/en/worktrees) | 2.1.133, and 2.1.154 for a linked worktree | D24, D84 |
| `.worktreeinclude` | [Copy gitignored files into worktrees](https://code.claude.com/docs/en/worktrees) | | D88 |
| The refusal of a write to the main checkout | [How Claude Code enforces isolation](https://code.claude.com/docs/en/worktrees) | | D84 |
| `.claude/settings.local.json` | [Settings files and who they affect](https://code.claude.com/docs/en/settings) | | D24, D83 |
| `autoCompactWindow` | [`autoCompactWindow`](https://code.claude.com/docs/en/settings-reference) | | D83 |
| Deny rules on paths | [How path patterns match](https://code.claude.com/docs/en/permissions) | | D9 |
| Deny rules on shell commands | [Wildcard patterns](https://code.claude.com/docs/en/permissions) | | D80, D91 |
| `timeout` in front of a command, which a rule looks past | [Wrappers](https://code.claude.com/docs/en/permissions) | | D91 |
| The permission modes | [Available modes](https://code.claude.com/docs/en/permission-modes) | | D14, D60, D61, D85 |
| The sandbox | [Commands that Bash sandboxing covers](https://code.claude.com/docs/en/sandboxing) | | D85 |
| The session's scratchpad folder, `scratchpad_dir` | [Common input fields](https://code.claude.com/docs/en/hooks) | 2.1.257 | none |
| The model aliases | [Model aliases](https://code.claude.com/docs/en/model-config) | | D30, D34 |
| `ANTHROPIC_DEFAULT_SONNET_MODEL`, which says what `sonnet` names | [Environment variables](https://code.claude.com/docs/en/model-config) | 1.0.88 | none |

### Tools, pages and apps

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| The `Bash` tool and its time limit | [Timeout and output limits](https://code.claude.com/docs/en/tools-reference) | | D91 |
| The `PowerShell` tool | [PowerShell tool](https://code.claude.com/docs/en/tools-reference) | 2.1.84 | D41, D80, D91 |
| The `Edit`, `Write` and `NotebookEdit` tools | [Tools reference](https://code.claude.com/docs/en/tools-reference) | | D9 |
| `AskUserQuestion`, the ask tool | [AskUserQuestion tool behavior](https://code.claude.com/docs/en/tools-reference) | | D11, D46, D78 |
| The `preview` of an option in the ask tool | [Option previews (TypeScript)](https://code.claude.com/docs/en/agent-sdk/user-input) | | D40 |
| `SendUserFile` | [Tools reference](https://code.claude.com/docs/en/tools-reference) | | D39, D46 |
| `PushNotification` | [Tools reference](https://code.claude.com/docs/en/tools-reference) | 2.1.110 | none |
| A page published on the person's account | [Create an artifact](https://code.claude.com/docs/en/artifacts) | | D36, D42, D43 |
| The question before a page is published | [When Claude Code asks before publishing](https://code.claude.com/docs/en/artifacts) | | D44 |
| `sendToClaude` and `canSendToClaude`, of a page's `comments` capability | no page; the description the page tools give of themselves | | D38 |
| The desktop app's saved environments | [Set environment variables for local sessions](https://code.claude.com/docs/en/desktop) | | D3, D89 |
| The desktop app's `start_session` | [Ask Claude to open another session](https://code.claude.com/docs/en/desktop) | | D89, D90 |
| The desktop app's `set_session_title` | no page; the tool's own description | | D75 |
| The desktop app's `get_session` | no page; the tool's own description | | D75 |
| A desktop session in WSL | [Start a WSL session](https://code.claude.com/docs/en/desktop-wsl) | | D85 |
| A desktop session over SSH | [Connect to a remote machine and start a session](https://code.claude.com/docs/en/desktop-ssh) | | D85 |
| Remote Control, from the phone | [Start a new session from your phone or browser](https://code.claude.com/docs/en/remote-control) | 2.1.51 for `claude remote-control` | D3, D39, D72, D90 |
| The editor extension | [Use Claude Code in VS Code](https://code.claude.com/docs/en/vs-code) | 2.0.0 | D3, D36, D71 |
| A cloud session, which orchestra does not serve | [Use Claude Code in the cloud](https://code.claude.com/docs/en/claude-code-on-the-web) | | D85 |
| `/clear`, and the name a session keeps after it | [Manage context within a session](https://code.claude.com/docs/en/sessions) | | D70, D72, D75 |
| `/resume`, where a cleared conversation stays | [Resume a session](https://code.claude.com/docs/en/sessions) | 1.0.27 | none |

## The baseline

The wall time orchestra 0.5.3 adds to each tool call, taken by D28. One fixed scripted session is run
with the plugin on and off alternately, in one sitting. The same measure is taken on 1.0 before its
release, so that the two can be compared.

| Where | Each pair: plugin off, plugin on | Added to each tool call | Spread |
| --- | --- | --- | --- |
| Windows | To be filled | To be filled | To be filled |
| WSL | To be filled | To be filled | To be filled |

### The scripted session

To be filled: the session, complete enough that another reader repeats it.
