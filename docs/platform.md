# What Claude Code really does

Orchestra 1.0, which is being built, rests on claims about Claude Code: that an event carries a
field, that a call works on Windows, that a setting is read from one file and not from another. This
page records what happened when each claim was tried, so that whoever builds on one knows whether it
was seen or only read. It is no guide to orchestra: [the page of commands](commands.md) says what
orchestra does.

**How to read it.**

- Each claim is tried by one **drive**, which has a number from D1 on. Most drives use the **probe**,
  a small plugin made for these trials and shipped nowhere.
- A verdict rests on an exit code or on a file the probe wrote, never on what the model said. Some
  drives need a person at the desktop app or a phone. The maintainer made those in one **sitting**, or,
  where the row names a test session, Claude Code made them in one it opened in the app. There the
  command is the step that was taken, and the verdict is what was seen.
- Where a claim is about what Claude Code does with a call, and not about a model, some drives put a small
  local server in the model's place, with its answers fixed in advance. The page calls it the **stand-in**. It
  proves nothing about a model.
- There are three verdicts:
  - **holds**: every part of the claim was seen. A drive that only records reads "holds" once the
    recording is made. "Holds, but for" names a part that nobody has looked at.
  - **refuted**: at least one part was tried and did not happen, and the cell names the fallback now
    in force.
  - **not drivable**: it could not be tried, and the cell says why. Where no part could be tried, the
    command is "none".
- A drive that was given up before it was tried stands under [Withdrawn drives](#withdrawn-drives) with the
  reason. Nothing is built on what it would have tried.
- A row whose parts ended differently takes the worst verdict: refuted before not drivable, and not
  drivable before holds. The cell names each part that does not hold, with that part's own verdict.
- "Recorded:" in a claim opens a measurement or an open question. It is answered, and never makes a
  row refuted.
- "Moved to S5's sitting:" opens a part that a person tries later, when the real program stands in the
  probe's place. S5 is the fifth of the eight sessions that build 1.0. Until then the fallback named beside
  it holds. Only D36, D39, D44, D71, D72 and D75 may say so.
- "Not made, the fallback is in force:" opens a part that nobody tries before the release, with the reason
  and the fallback. Only D13, D74 and D85 may say so.
- [One check](../checks/platform.check.ts) fails while a drive has no row, an empty cell or another
  verdict than these, while a row says "waits for", while one of these two clauses stands in the row of another drive, while a place on this page
  is still marked as open, while the verdict on the runtime is missing, and while a link within the page or into
  the repository leads nowhere.

## The verdict on the runtime

The whole program of 1.0 is meant to be one mod: TypeScript files that Claude Code loads itself, with
no Python and nothing to install but Git, which work that changes a person's files needs. Eight drives decide
whether that stands.

| Condition | Drives | What each drive showed | The fallback, if it fails | The fallback in force |
| --- | --- | --- | --- | --- |
| The program's files are written safely on a real disk, on Windows and Linux | D21, D23 | On Windows, in WSL and on hosted Linux, Windows and macOS: D21 is refuted for a file that several conversations change in place, which a reader can find empty. A session's own record, written under a temporary name and renamed, showed no harm, once a rename that Windows refuses is tried again. D23 holds: each spelling of a path that was tried resolves to one path, but for a network spelling, which Claude Code refuses | The small records several conversations share move to `$.store`. If a session's own record is unsafe in files too, the runtime fails | Another than the planned one, and all of it in files: every record is replaced by a rename and never changed in place, and what several conversations share is one small file for each entry ([how](#d21)). `$.store` was left, since it forgets its values once no session has used it for 30 days, and each configuration folder has a store of its own |
| A folder is copied in acceptable time by some route a mod has | D22 | D22 holds: 378 MB are copied in 2.5 to 4.3 seconds by `robocopy` on Windows and in 0.6 to 1.3 seconds by `cp -R` in WSL, against the minute allowed | 1.0 copies no folder by itself, so nothing rests on it. The runtime stands | None is needed |
| Tests run in CI on three systems, and the lowest release the plugin needs installs there | D5, D6, D7 | All three hold: 2.1.347 installs on the three systems and accepts the mod there; `claude plugin test` and the headless command run there with no sign-in; the checks run under Node with nothing installed, tried on Windows and in WSL, and `claude plugin test` leaves them alone | The checks that read files are run by hand in each session and before each release, not in CI | None is needed |
| The mod loads and works in a real headless session on macOS | D1, D33 | Both hold: on a hosted macOS runner the mod loads, and a real session of one turn, signed in by the token alone, calls its tool. The same holds on hosted Windows and Linux, and a pull request's run is refused the token | None on macOS: the runtime fails. Where D33 fails only on Windows or Linux, that system's driven runs are made on the maintainer's machine. Where only D33's part on the token fails, the runtime's verdict does not change, and every hosted run stops until that is repaired | None is needed |

The closing line reads "stands", "stands with a fallback" or "fails", and is written once all eight
drives have their verdict.

**The runtime:** stands with a fallback

## The releases of Claude Code

| What | Release | Where it comes from |
| --- | --- | --- |
| The lowest release the plugin needs | 2.1.347 | D5 |
| In WSL, as found before the first drive there | 2.1.346 | `claude --version` |
| In WSL, after an update | 2.1.352 | `claude update`, from 2.1.346 |

Most trials in WSL ran before that update, so one release below the lowest the plugin needs. Each row names its
release.

## The drives

| Drive | Claim | Where it was tried | Command | Exit code, or what was seen | Claude Code | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | The probe's mod loads on macOS, and its tool can be called | A hosted macOS 26 runner on Arm | `claude --plugin-dir <probe> -p '/probe exit 42'`, then `claude --plugin-dir <probe> -p 'Call the tool mcp__probe__echo once ...' --model haiku --max-turns 3 --tools Read --allowedTools mcp__probe__echo`, signed in by the CI token alone | The first exits 42, the code only the mod returns. The second exits 0, and the probe's file holds the call of its tool, with the text the prompt asked for. [The run](https://github.com/felzab/orchestra/actions/runs/50266937479/attempts/3) | 2.1.352 | holds |
| D2 | Where Claude Code's built-in guard loads, it passes over none of the native events orchestra hooks, apart from `prompt.context`, `settings.read` and, where managed settings hold a hook for worktrees, `vcs.isolate`. It loads in two places: in a session on a Team or Enterprise login, for which this row gives what the documentation says, and on a machine with a managed settings file, for which it gives which of the probe's handlers and tools still answer, once with the file as it is and once with `allowedMcpServers` in it set to an empty list | A hosted Linux runner with a managed settings file; for a Team or Enterprise login, the documentation | `claude --plugin-dir <mod> -p /guard` with no managed settings file, with an empty one, with one deny rule in it, with `allowedMcpServers` set to an empty list, and with a hook for `WorktreeCreate`; in each also a turn with the stand-in that starts an agent | The mod loaded in all five. The guard loads in the last three: the events of the session, the turn, the tools and the agents still ran there, and `settings.read` and `classic.UserPromptSubmit` were passed over, with the worktree hook `vcs.isolate` too. The mod's tool was refused with the empty list alone, and its write of a settings file in all three. [The first run](https://github.com/felzab/orchestra/actions/runs/50268266709) and [the second](https://github.com/felzab/orchestra/actions/runs/50278654566), which both [ended red through another job](#d21), and [the detail](#d2) | 2.1.352 | not drivable for a Team or Enterprise login: there is none here, and the documentation says that the same guard loads there. On the machine with managed settings each native event that was tried holds; [those not tried](#d2) are named |
| D3 | A session started in the desktop app from a saved environment that names the probe in `CLAUDE_CODE_PLUGIN_DIRS` loads it, or a plain session loads it from the folder's `.claude/skills/`. The probe's command then runs in the desktop app, in the editor extension and from the phone over Remote Control. In the app and in the editor extension, a command page that a person types is answered by the probe's `command.run` hook, which sets a flag, and after it a tool and an agent type that the flag offers can each be called. Beside an installed plugin of the same name, the app follows the order documented for a terminal. Recorded: how the phone reaches such a session | The desktop app on Windows; the phone over Remote Control; the editor extension in VS Code | A saved environment that names the probe in `CLAUDE_CODE_PLUGIN_DIRS`, and in the extension a copy of the probe in the folder's `.claude/skills/`; `/probe:press` typed in the app and in the extension, and `/remote-control`, then `/probe` typed on the phone | The probe loaded by the environment in the app and from the folder in the extension, there from the second conversation on. `/probe:press` reached the probe's `command.run` hook with the origin `composer` in both; then the tool answered and the agent type ran. `/probe` from the phone was answered with the origin `bridge`. [The detail](#d3) | 2.1.352 in the app, 2.1.352 in the extension | not drivable in one part: the order beside an installed plugin of the same name in the app, since the probe is never installed; a terminal follows [the documented order](https://code.claude.com/docs/en/plugins/loading). The rest holds |
| D4 | `modules` in `hooks/hooks.json` can name `../mod/index.ts`: the mod loads, and `claude plugin validate --strict` accepts that form | Windows and WSL | `claude --plugin-dir <probe> -p '/probe exit 42'`, and `claude plugin validate --strict <probe>`, with `"modules": ["../mod/index.ts"]` | The run returned 42, the code only the mod returns, and the validation exited 0, on both. With `modules` naming a missing file the validation exits 1, on both | 2.1.352 on Windows, 2.1.346 in WSL | holds, for a mod in one file; D5 tries one of two files |
| D5 | The lowest release that holds every surface listed below, and whose `claude plugin validate --strict` accepts a mod of two files under `../mod`, one importing the other with its `.ts` ending, installs on hosted runners of three systems. The latest release accepts that mod there too. Recorded: what `claude plugin validate --strict` reads, at both releases, at a root that holds both a marketplace file and a plugin manifest | Hosted runners: Windows Server 2025, macOS 26 on Arm, Ubuntu 26.04 | `npm install --prefix <folder> @anthropic-ai/claude-code@<release>`, then `claude plugin validate --strict` on each of three made-up plugins | The lowest release is 2.1.347. There and at 2.1.352, on all three systems: the install exits 0, the mod of two files 0, the root with both manifests 0, the type check of the events and calls 0. At 2.1.346 and 2.1.333 the mod of two files exits 1. [The run](https://github.com/felzab/orchestra/actions/runs/50266777132), and [the detail](#d5) | 2.1.333, 2.1.346, 2.1.347 and 2.1.352 | holds; `$.session.info`, which the type check left out, was tried at 2.1.347 later ([the detail](#d5)) |
| D6 | `claude plugin test`, and a headless call of the probe's command with no model call, run on hosted runners of three systems with no sign-in | Hosted runners of the three systems, signed out: `claude auth status` exits 1 | `claude plugin test <probe>`, and `claude --plugin-dir <probe> -p '/probe exit 3'` | The same on all three: the tests exit 0, and 1 with a failing test planted; the probe's command exits 3, and the probe's file holds the call. With the probe's `modules` entry removed the load check fails. [The run](https://github.com/felzab/orchestra/actions/runs/50266777132) | 2.1.347 and 2.1.352 | holds. A test has to answer each call the mod makes beneath a hook. Where an answer is missing the hook is skipped and the test fails, as in [a later run](https://github.com/felzab/orchestra/actions/runs/50287699388) at both releases: "no implementation for clock.sleep" |
| D7 | `claude plugin test` leaves `*.check.ts` files alone, and `node --test "checks/**/*.check.ts"` runs them with nothing installed. Recorded: the exit code where the pattern matches no file | Windows and WSL | `claude plugin test <folder>` beside a failing `checks/deep/sample.check.ts`, then `node --test "checks/**/*.check.ts"` on the same file | `claude plugin test` exits 0 and names no such case; `node --test` exits 1, and 0 once the check is repaired, with no package installed. Recorded: where the pattern matches no file, `node --test` exits 0. So does `node --test checks`, which ran 0 tests (Windows). `claude plugin test` itself exits 1 in a folder with no `*.test.ts` | 2.1.352 on Windows, 2.1.346 in WSL; Node 26.13.1 in WSL | holds; a step that runs the checks must itself fail where no check file is found |
| D8 | An agent's `effort` can be set on the `Agent` call by a `tool.call` handler or, where that is refused, through `turn.step` | Windows | `claude -p` with a mod that answers `tool.call` on `Agent` with `next({ ...e, effort: 'low' })`, and a second run that does the same at `turn.step` | Exit 0 both. The session ran at `high` and the agent's definition names `medium`; the agent's last request carried `low` by each route. An unknown level on the call is refused and no agent starts; an `effort` given to `agent.spawn` is ignored without a word | 2.1.352 | holds, on the `Agent` call, which is the route to use: a change at `turn.step` has to be made again at each request |
| D9 | An `agent.spawn` handler can set `cwd`, so that an agent runs in a folder the program made. Its edits there draw no permission prompt in default and accept-edits mode. The program reads each documented form of a deny rule, from each settings scope, as Claude Code does. Recorded: which of those rules match in that folder, and whether a call answers "is this path denied" | Windows and WSL; the tree once a plain copy and once a git worktree, outside the session's folder | `claude -p` with the probe's handler answering `next({ ...e, cwd })` at `agent.spawn`; each permission mode; 18 forms of a deny rule in six scopes, for `Read` and `Edit` rules, read by a matcher written from the documentation | Exit 0. The agent's `pwd` is the tree. In default and in accept-edits mode each edit in it asks, and so does each read. The program's own reading agreed with Claude Code in 738 of 738 cases on each side. Recorded: relative rules hold in the tree, rules that name the person's folder do not, and `$.tool.check` answers "is this path denied". [The detail](#d9) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in one part: edits in the tree ask for permission. In force: an agent is dispatched with `isolation: "worktree"` and gets its tree from Claude Code, under `.claude/worktrees/`, where accept-edits mode asks about no edit ([D24](#d24)). All work that changes a person's files has git, and orchestra sets it up where it is missing. `cwd` is not used: it would serve only with a tree inside the session's working directories. The other parts hold |
| D10 | An `agent.spawn` handler can refuse to continue an agent that is past its limit of rounds | Windows | `claude -p` with a mod that counts the `agent.spawn` events holding `e.resume` and returns `{ deny: <reason> }` past a limit of 3 | Exit 0. Rounds 2 and 3 resumed. Round 4 was refused: the agent started no turn, and `SendMessage` returned `success: false` with the mod's reason. Without the limit round 4 ran. A message to an agent that is still running is delivered and raises no `agent.spawn`; it is seen only at `tool.call` on `SendMessage` | 2.1.352 | holds |
| D11 | A handler reads the person's answer to the ask tool from `await next(e)` | Windows | A headless run on a real model that calls the ask tool, answered by the permission-prompt tool of D78 with `None of these: "7f3" — grün & 日, please`; a second run answered with an offered label | Exit 0 both. `result.answers` of what `await next(e)` returns holds the answer word for word, under each question's full text, for one question and for two. `result.text` is a sentence written for the model, whose wording changes with the kind of answer | 2.1.352 | holds; the answer is read from `answers`, not from `text` |
| D12 | `turn.complete` carries an API error, and `session.end` arrives with the reason `clear` | Windows | Headless runs of several prompts: one answered with HTTP 400 by the stand-in and then `/clear`, one with HTTP 529, and one against the real service with an unknown model name and then `/clear` | `turn.complete` came with `"answer":""`, `"isAborted":false` and `"reason":"error"` in all three; `session.end` with `"reason":"clear"` and the ended conversation's id in both runs that cleared. Which error it was stands only in `classic.StopFailure`, in `error`: `unknown`, `server_error` and `model_not_found` | 2.1.352 | holds |
| D13 | `$.session.compact()` and `$.session.usage()` work in a live session, `session.measure` is raised when a usage window moves by a point, and a change of account can be told, in the desktop app and in a terminal. Recorded: which windows an account reports; what `$.session.identity()` answers; what `$.session.usage()` gives under an API key; whether one account's reset time is the same at two readings; the steps of the app's account menu in its own words; what the change does to an open session, to the configuration folder and to what a new session finds; which call from Windows reaches `claude auth status` in WSL, which of its fields names the account, and how many seconds a stopped WSL takes to answer | Windows, headless, and in a terminal for the compaction; WSL for `claude auth status` | The probe calls each from its command, from a timer and at `turn.complete`; a session held idle for 600 seconds between two prompts; `wsl.exe -- claude auth status`, and the same through `bash -lc`; for the change of account a person at the desktop app, with one agent at work: `/orchestra:switch`, the change, then `/orchestra:start` in a new session | `usage()` gives no window before the session's first reply, then `seven_day` alone, with its share and reset time. `session.measure` came with the reply that showed the week two points higher, and not while the session was idle. `compact()` works in a terminal and is rejected headless. `identity()` answers `deny`. In WSL `claude auth status` is reached through a login shell, and once WSL is signed in its field `email` names the account. After the change of account in the app a new session went on with the work, and nothing of it was lost. [The detail](#d13) | 2.1.352 on Windows, 2.1.346 in WSL; the change of account 2.1.358 | refuted in one part: `$.session.compact()` is rejected in a headless session. In force: `$.command.run` of `compact` from a timer, and `identity()` is refused, so 1.0 recognises no account, though its address reaches a mod at `prompt.context` ([The signed-in account](#what-was-tried-beside-the-drives)). `usage()` holds, and `session.measure` holds at the next reply. `usage()` under a real API key: not drivable, since none was at hand. The change of account in the desktop app holds: nothing of a work is lost, though 1.0 notices no change by itself. Not made, the fallback is in force: the change in a terminal, for which the [documentation of `/login`](https://code.claude.com/docs/en/authentication) stands |
| D14 | A tool a mod registers draws no permission prompt in any mode, the tool list in an agent's definition gives exactly those tools, and the model cannot issue a mod's command itself | Windows, headless; for a scheduled command also the desktop app | `claude -p --permission-mode <each of six>` with one tool the mod answers at `tool.call` and one it answers at `tool.run`, beside a permission-prompt tool that logs each question; an agent whose definition lists its tools; the model told to issue `/probe exit 5`; in a test session that Claude Code opened in the app, `/probe exit 7` scheduled with `CronCreate` | Prompts: none in any mode for the tool answered at `tool.call`; for the one answered at `tool.run` see [the detail](#d14). Tool list: exact in default mode; in auto mode the agent also has `SubagentHandback`. Command: the `Skill` tool refuses it, and the scheduled one arrived in the app as a prompt; no `command.run` was recorded for either | 2.1.352 | refuted in one part, the tool list in auto mode: Claude Code adds its own `SubagentHandback`, which only reports the agent's result. In force: the definitions stand as designed, since that tool writes nothing, and an agent that uses it without filing its report is sent back once, like any other. The other two parts hold, the first for a tool answered at `tool.call`, which is how orchestra answers its own |
| D15 | `tool.offer` withholds the tools from a conversation, and offers them once a command page is typed. Recorded: the tokens the plugin adds to a plain chat | Windows, headless and in a terminal | One plain prompt, a command page and another prompt, with the tools withheld by a `tool.offer` handler that the page turns round at `command.run`, and in a second trial at `skill.prompt`; the first request's input counted in five arms, five rounds, on two models | Exit 0. The plain chat's request held 0 of the probe's tools; from the request that carries the page on, all 48, by either event. Recorded, added to a plain chat by 48 tools and three agent types: 156 tokens with the tools withheld, all from the agents' descriptions; 0 with the agent types withheld too; 700 with the tools offered by name; 4,274 with their schemas. [The detail](#d15) | 2.1.352 | holds. In the desktop app and in the editor extension the tool and the agent type came with the typed page too ([D3](#d3)); the tokens were not counted there |
| D16 | An agent reads the guide files again after its own compaction, as its definition says | WSL | An agent whose definition names two files to read again before its next action when its context opens with a summary; the window lowered, so that each run compacted four times; its transcript read for the `Read` calls | Exit 0 in all five runs. Opus at `high` read both files after 8 of 8 compactions, and after 0 of 4 without that line in the definition. Sonnet at `medium` read them after 2 of 8. [The detail](#d16) | 2.1.346 | refuted in one part, for Sonnet at `medium`. In force: Sonnet gets only work small enough to end before a compaction, and any other goes to Opus at `high`; where a Sonnet agent compacted all the same, the program names it when its report is judged. It holds for Opus at `high` |
| D17 | A step longer than ten minutes runs to its end through `$.process.spawn` | WSL | `$.process.spawn` of a silent child that sleeps 660 seconds and ends with code 7, from the mod's command and from its tool | Both ran 660 seconds from start to end and gave `{"code":7,"signal":null}`; the turn that had called the tool then went on and ended normally. `$.process.run` rejects a limit above ten minutes: `init.timeoutMs is a whole number of ms, 1 to 600000` | 2.1.346 | holds |
| D18 | The `exitCode` a mod's command returns is the exit code of the headless run | Windows and WSL | `claude --plugin-dir <probe> -p '/probe exit <n>'` for 0, 1 and 2 | The shell read 0, 1 and 2: Git Bash and PowerShell on Windows, bash in WSL | 2.1.352 on Windows, 2.1.346 in WSL | holds. Under `--output-format stream-json` the field is ignored by the documentation, [Set the exit code of a non-interactive run](https://code.claude.com/docs/en/plugins/mods/api), which was not tried |
| D19 | `$.mcp.call` reaches a connected server, and the mod can learn that server's name as the person chose it and as the server reports it | WSL | `$.mcp.call` on two stub servers, one over standard input and output and one over HTTP on a free port; then `mcp.connect`, `$.tool.list`, `tool.describe`, `claude mcp list` and `claude mcp get` read for both names | Exit 0. The stubs' logs hold the three calls. The name the person chose is in `mcp.connect`, with no model call; `$.tool.list` gives it only as it is spelled in a tool's name. The name a server reports for itself is in none of them, and a call under it is rejected. No dialog came up for a call, so orchestra's own question is the only one | 2.1.346 | refuted in one part: the name a server reports for itself cannot be read. In force: that kind of name is left off the list of private names, and `status` says so. The call and the person's own name hold |
| D20 | Where a second hook rewrites the same `Agent` call, the mismatch is seen at `agent.spawn` | Windows | `claude -p` with the probe setting `model: opus` at `tool.call`, beside a second mod, and then beside a person's `PreToolUse` hook, that sets `haiku` and changes the prompt; in one more run the second mod changes the effort | Exit 0. The probe set `opus`; `agent.spawn` reported `haiku` and the changed opening of the prompt, for the second mod and for the settings hook. A changed effort was not there: the event carries none, and it showed only at the agent's `turn.step`. [The detail](#d20) | 2.1.352 | refuted in one part, the effort. In force: the program compares the effort at the agent's first `turn.step`. It holds for the model and the prompt |
| D21 | Files written through `$.fs` are safe on a real disk: a rename over a file a reader holds open, two processes writing with `ifVersion`, twenty writers of one segment, a torn line, and a file of 4 MiB | Windows 11 on NTFS, WSL's own ext4, and hosted runners: Ubuntu 26.04, Windows Server 2025, macOS 26 on Arm | A script that starts headless runs of a small mod side by side, each `claude --plugin-dir <mod> -p '/drive <role>'`. A role writes, renames or reads through `$.fs` and returns 0 where it saw nothing wrong, 10 where it saw the harm and 11 where a write was refused; beside each case stands one without its protection | The same in all five places. Rename: exit 0, no torn read in 166,200 (Windows), 144,984 (WSL), and 35,240, 63,064 and 45,496 (hosted Linux, Windows, macOS); on Windows, over a file another program holds open, exit 11, and 0 once the holder let go. `ifVersion`: no update lost, and of several processes that create one name one alone wins, but a reader of a file written in place found it empty or half written, exit 10. Twenty writers: every line kept. A torn line: only that line is lost. 4 MiB: written and read back equal. [The hosted run](https://github.com/felzab/orchestra/actions/runs/50278654566), which [ended red through another job](#d21), and [the detail](#d21) | 2.1.352 on Windows and the runners, 2.1.346 in WSL | refuted in two parts. A file written in place with `ifVersion` can be found empty by a reader, and torn after a crash; in force: every record is written under a temporary name and renamed, never changed in place, and what several conversations share is one small file for each entry. 1.0 builds no claim and no lock between conversations ([what it does](#d21)). On Windows a rename over a file held open is refused, with the old file whole; in force: it is tried again for up to 12 seconds, a chosen figure, and then the person is told which file is held; at a session's end it is tried once. The other parts hold |
| D22 | A folder of 378 MB is copied within a minute through `$.fs`, or through `robocopy` or `cp -R`. Recorded: which is faster, and by how much | Windows 11 on NTFS, and WSL's own ext4 | From inside the mod, in turn: `robocopy <from> <to> /E /XJ /R:0 /W:0 /NFL /NDL /NJH /NJS /NP` or `cp -R <from> <to>`, and `$.fs.list` with `$.fs.copy`; a made-up folder of 3,011 files, 377.8 MB, with no `.git` | Every round of every route took less than a minute. Windows, four rounds: `robocopy` 2.5 to 4.3 seconds, `$.fs` 8.0 to 44.6. WSL, five rounds: `cp -R` 0.6 to 1.3 seconds, `$.fs` 16.0 to 40.7. Recorded: the system's program is faster, 3.8 and 26 times by the median against `$.fs` with 16 copies at a time. [The detail](#d22) | 2.1.352 on Windows, 2.1.346 in WSL | holds; the route is the system's program, `robocopy` on Windows and `cp -Rp` elsewhere |
| D23 | Every spelling of a path on a real disk resolves to one path: links, the long-path prefix, the drive's form, upper and lower case | Windows 11 on NTFS, WSL's own ext4, and hosted runners: Ubuntu 26.04, Windows Server 2025, macOS 26 on Arm | The same script as in D21. Its mod takes off the long-path prefix, reads the drive's form, asks `$.fs.stat` with `resolve`, and then takes each name as its folder lists it | Exit 0 in all five places: each spelling tried but a network one gives the one path of its folder, and folders that differ stay apart. On macOS another case, and an accent written in two ways, lead to the folder as it was made. Claude Code's own answer alone is not enough, exit 10: on Windows it refuses the long-path prefix and looks for `/c/...` in another place, and in WSL it keeps a Windows drive's upper and lower case as typed. [The hosted run](https://github.com/felzab/orchestra/actions/runs/50278654566), which [ended red through another job](#d21), and [each spelling](#d23) | 2.1.352 on Windows and the runners, 2.1.346 in WSL | holds, where the program reads the prefix and the drive's form before it asks Claude Code, and then takes each name as its folder lists it. A network spelling is refused, `\\localhost\C$\...` for a local folder too |
| D24 | `worktree.baseRef: "head"` is honoured from `.claude/settings.local.json`, and `.git/info/exclude` hides the worktree folder and that settings file | A throwaway clone on Windows and in WSL, the session's branch one commit ahead of the remote's `main` | `claude -p`, an agent dispatched with `isolation: "worktree"`, then `git worktree list --porcelain` and `git status --porcelain` | Exit 0. The worktree's base equals the tip of the session's branch, also after the branch moved; without the key it is the remote's `main`. With `.claude/worktrees/` and `.claude/settings.local.json` in `.git/info/exclude`, `git status --porcelain` prints nothing; without them, `?? .claude/` | 2.1.352 on Windows, 2.1.346 in WSL | holds; a key written while the session runs is [not honoured at once](#d24). Orchestra writes no such key: a handler of `settings.read` gives the base, and Claude Code makes each agent's worktree on the session's commit ([tried beside the drives](#what-was-tried-beside-the-drives)) |
| D25 | A browser renders a local page headless to a picture of a given width, within a time limit. Recorded: the flags, and whether a headless run can hang | Windows with Edge; hosted runners with Chrome, Ubuntu 26.04 and macOS 26 on Arm | `<browser> --headless --user-data-dir=<fresh folder> --no-first-run --no-default-browser-check --disable-extensions <the system's flag> --hide-scrollbars --screen-info={<width × scale>x<height × scale> devicePixelRatio=<scale>} --start-fullscreen --force-device-scale-factor=<scale> --screenshot=<file> <address>`, started by a mod that ends it after a time limit. The first form, on all three systems, had `--window-size=<width>,900` in place of the screen | Exit 0. On Windows 30 of 30 pictures, at 320, 360, 390, 768 and 1,280 pixels and at scale 1 and 2, of a local file and of a served page that forbids framing, held the page laid out at the width asked for, with its right edge. The first form gave pictures 390 and 1,280 pixels wide in each place; on Windows the page in those below about 500 was laid out at 492 and cut off. Recorded: a headless run can hang. A page with an endless script never ended by itself in any of them; it was stopped at the limit, with no process left. [The flags](#d25), [the hosted run](https://github.com/felzab/orchestra/actions/runs/50268266709), which ended red on macOS by [a fault of the trial's script](#d21), and [a second one](https://github.com/felzab/orchestra/actions/runs/50278654566) with the same results on both systems, which ended red through another job. [A third one](https://github.com/felzab/orchestra/actions/runs/51195326733) had the screen in the command: on both systems each of five sizes, from 320 by 900 to 1,440 by 5,000 at scale 1 and 2, was laid out and drawn as asked. [A fourth one](https://github.com/felzab/orchestra/actions/runs/51220367616), with Claude Code 2.1.356, ran the operation `render` at 390 and 1,280 pixels and `scripts/page-test.ts` at its five widths: both ended with exit 0 on Linux and macOS with Chrome, and on Windows with Edge | 2.1.354 for the mod, on Windows; Edge 159, Chrome 159 on Linux, Chrome 158 on macOS | refuted for `--window-size` below about 500 pixels. In force: the browser's virtual screen has the picture's size and the window fills it, with the time limit set from outside |
| D26 | Recorded: what an install from a local marketplace copies into the plugin cache | Windows, in a configuration folder made for the trial | `claude plugin marketplace add <folder>`, then `claude plugin install <plugin>@<marketplace>` | Exit 0 both. From a local folder every file was copied except `.git`, ignored and untracked ones included (22 files, 107,210 bytes), yet the plugin runs from the source folder and not from the copy. From the same repository as a git source only the committed files were copied (19 files, 103,600 bytes), tests and evals among them. `claude plugin list` in the person's own configuration names no probe | 2.1.352 | holds |
| D27 | Recorded: what the third dispatch returns where `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` is 2 | Windows | `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS=2 claude -p` with three `Agent` calls, the first two still running | Exit 0. The third returns at once with `isError: true` and "Concurrent subagent limit reached. You can run 2 subagents at once. Do not retry. If the user wants more concurrent subagents, ask them to increase CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS." It raises no `agent.spawn`, so a mod sees it only in what `next(e)` returns at `tool.call`. A mod's own `$.agent.spawn` resolves to `{ deny }` with the same text. Once an agent has ended, the same call starts | 2.1.352 | holds; `$.agent.limits()` gives the limit beforehand: 2 here, and 20 with the variable unset. Since 2.1.349 the documentation gives 64 where it is unset, or 32 with 4 GB of memory or less, and a value under `env` in the person's settings stands over the shell's |
| D28 | Recorded: the wall time orchestra 0.5.3 adds to each tool call, as [the baseline](#the-baseline) gives it | Windows, and WSL in its own file system; headless, with the stand-in in the model's place | `python checks/baseline/speed.py <claude program> <plugin folder> <new folder> --pairs 5`, and the same with `--open`: 50 fixed tool calls a run, the plugin on and off alternately, five pairs after one that fills the caches | Exit 0 each time. Added to a call, as the median of the pairs (lowest to highest): with none of 0.5.3's own sessions open 54.8 ms (51.1 to 59.6) on Windows and 13.8 ms (13.2 to 25.4) in WSL; with one open 97.4 ms (96.7 to 105.1) and 38.2 ms (35.6 to 39.9). The cost lies on Edit and Write; Read and Bash gain next to nothing | 2.1.352 | holds |
| D29 | Recorded: a real payload of every event orchestra uses, and what `$.session.send` and `$.session.version` answer | Windows and WSL | `claude -p` with the probe loaded, in live sessions with a real model and with the stand-in, and one terminal session on each side, and one person's look in the desktop app ([D38](#d38)), and later [the runs on the ask tool's result](#what-was-tried-beside-the-drives); then a script that replaces each path, id and date | 189 files, 99 from Windows and 90 from WSL, under [`checks/payloads/`](../checks/payloads). Recorded: `$.session.version()` gives `{ version, base, builtAt }`; `$.session.send` to a name nobody holds gives `isDelivered: false` with a reason, and to an agent that has just ended `isDelivered: true`, which starts it again. [Each event's file](#d29) | 2.1.352 on Windows, 2.1.346 in WSL; the later files of the ask tool 2.1.354 and 2.1.352 | holds for the events that have a file. `prompt.context`, `settings.read`, `mcp.connect`, `classic.UserPromptSubmit` and `state.set` have none; the session that builds the handler of one records it |
| D30 | Each model alias resolves to a model on Amazon Bedrock, on Google Cloud's Agent Platform (Vertex) and on Microsoft Foundry | nowhere | none | Documentation only: every alias names a model on all three. From 2.1.354 on `opus` names Opus 5.6 and `sonnet` Sonnet 5.6 there, but for some regions of Amazon Bedrock and its Mantle endpoint ([Model aliases](https://code.claude.com/docs/en/model-config)). [Each alias, and where the sources differ](#d30) | none; the pages were read on 2026-12-23 | not drivable: no login with any of the three providers was available |
| D31 | A plain folder can have a private history: a git directory outside the folder, a first commit, a worktree given to an agent, a merge checked out into the folder, and an undo, with no `.git` left in the folder. Recorded: the time the first commit takes | Windows and WSL, on the folder of D22 | `git --git-dir=<history> --work-tree=<folder>` for each step, run by the mod; an agent edits, creates, deletes and overwrites files in its worktree | Every step exits 0 on both. The agent's worktree was answered by the mod at `vcs.isolate`. After the undo the folder's files have the same hash as before the merge, and no `.git` is in it. Recorded, the first commit: 23.8 to 25.6 seconds on Windows, 11.1 to 14.7 in WSL. [The detail](#d31) | 2.1.352 on Windows, 2.1.346 in WSL | holds, with the worktree given by `vcs.isolate`; given by `cwd` alone, the agent could neither read nor change a file there. 1.0 builds nothing on it: where git is missing, orchestra sets it up in the folder itself |
| D32 | A handler can open the program's own dialog with `$.ui.ask`, run `gh` through `$.process` to list issues, create one and add a reaction, and send a notification to the phone. A stand-in for `gh` records the calls, so no real issue is made | Windows, headless and in a terminal | `$.ui.ask` from the probe's command and from a `tool.call` handler; `gh` through `$.process`, with a stand-in for `gh` first on the path; `$.ui.notify`, and `$.tool.call` of `PushNotification` | The dialog's answer "Blue" was recorded from both places, and a terminal draws the dialog. The stand-in recorded the three calls, quotation marks and a line break intact, each with exit 0. `$.ui.notify` reaches a terminal only. `PushNotification`, called by the mod, answered `pushSent: false`, since Remote Control was off or the person was at the keyboard. In the sitting a question left open reached the locked phone as a notification. [The detail](#d32) | 2.1.352, and 2.1.358 for the phone | holds, but for a `PushNotification` of the mod's own that reaches a phone; where none does, the coordinator's next turn tells the person |
| D33 | A real headless session, one turn with one tool call, runs on hosted Windows, macOS and Linux runners signed in by the CI token alone. `drives.yml` starts from a push to `drive/**`, and a pull request's run cannot read the token | Hosted runners: Windows Server 2025, macOS 26 on Arm, Ubuntu 26.04 | A push to `drive/session`, whose jobs run the two commands of D1, the second with the CI token. For the pull request, a throwaway branch whose `drives.yml` also starts from `pull_request` | On each system the mod loads (42), and the session exits 0 with the one tool call in the probe's file. [The run](https://github.com/felzab/orchestra/actions/runs/50266937479/attempts/3) was started by the push. In [the pull request's run](https://github.com/felzab/orchestra/actions/runs/50274932923) each job that names the token's environment was refused with no step run. [The detail](#d33) | 2.1.352 on the three, and 2.1.347 on Ubuntu | holds |
| D34 | An agent whose definition names `model` and `effort` runs on those and not on the session's, where the call names neither. A full model id is accepted in place of an alias, on the `Agent` call or from an `agent.spawn` handler | Windows | `claude -p --model haiku --effort high` dispatching an agent whose definition names `sonnet` and `medium`; then `claude-sonnet-5` set on the `Agent` call, and by `next({ ...e, model })` at `agent.spawn` | Exit 0. The agent ran on `claude-sonnet-5-5` at `medium`. On the `Agent` call the full id is refused with `InputValidationError`, whether the model or a mod sets it, and no agent starts; from `agent.spawn` the agent ran on `claude-sonnet-5`. [The detail](#d34) | 2.1.352 | holds; a full id goes through `agent.spawn`, never on the `Agent` call |
| D35 | A plugin loads with no option required and some without a default, the values reach `register(on, options)`, and a handler can write the plugin's own option with `$.config.set`. Recorded: whether it can set an option back to not set, and what `/config` and `claude plugin configure` show for one that is not set | WSL, and a hosted Linux runner, with no install, no model and no sign-in; the desktop app on Windows for `$.config` alone | `claude -p '/probe exit 42'` with the probe in the configuration folder's `skills/`; the options recorded at `register`; `$.config.set` in a headless and in a terminal session; `claude plugin configure`; in a test session that Claude Code opened in the app, `$.config.list` and `$.config.set` | The same in WSL and on the runner. The plugin loads (42). A choice with neither a default nor `required: true` stops it from loading, and the validation exits 1. The values reach `register`; one that is not set arrives as an empty string. `$.config.set` writes in a terminal, and headless it is rejected, `no /config row with key probe.plan`. In the app `$.config.list` gives the plugin no row of its own, and `$.config.set` is rejected, `no /config row with key probe.note`. Recorded: [setting back, and what is shown](#d35). [The hosted run](https://github.com/felzab/orchestra/actions/runs/50268266709), which [ended red through another job](#d21) | 2.1.346 in WSL, 2.1.352 on the runner and in the app | refuted in two parts. A choice without a default stops the load, and `$.config.set` finds no options in a headless session, nor in the desktop app. In force for both: orchestra keeps a person's settings in one small file of its own on every surface, so nothing of 1.0 rests on the options. The rest holds |
| D36 | The program can tell whether a session can publish pages, by the page tools in `$.tool.list()` and in a subagent's tools, and they are absent in a headless run | Windows and WSL, in a signed-in terminal and headless; in part the desktop app and the editor extension on Windows | The probe's command records `$.tool.list()`, and a `tool.offer` handler records what the conversation and a subagent are offered | Signed in, a terminal holds 42 page tools, `mcp__claude-artifacts__publish_files` among them, in all three lists. Headless there is none. In the desktop app, in test sessions that Claude Code opened, the conversation and a subagent are offered 42 or more, and in the editor extension the conversation is offered 42. `$.tool.list()`, called once in the app, holds 42, that one among them; in the extension it was not called. [The detail](#d36) | 2.1.352 on Windows, 2.1.346 in WSL | holds in a terminal, headless and in the desktop app, and in the editor extension for what is offered. Moved to S5's sitting: `$.tool.list()` in the extension, and a page published from the extension, since the real program publishes a page there; until then, where a publish is refused, the reply names the page's file on the computer |
| D38 | A tap on a published page sends its text with `sendToClaude`, and the local session that published it receives it word for word. Recorded: what `canSendToClaude()` answers in each kind of session, the consent asked at the first write, what happens above 4 KiB, and which event carries the text to the mod | The desktop app on Windows, with the page opened on the phone | A page that declares `comments`, published by the session; a tap on its button, which is enabled only while `canSendToClaude()` answers `available` | The session that had published the page received the seven lines word for word, an umlaut, curly quotation marks, `&` and `<plain>` among them, in a frame of Claude Code's own. The event is `prompt.submit` with the origin `composer`. No permission was asked at the first tap, with the session in bypass mode; no other mode was tried. `canSendToClaude()` was read in this one kind of session, and no text above 4 KiB was sent. [The detail](#d38) | 2.1.352 | holds in the desktop app. Not driven: a page published from a session in a terminal. Orchestra declares nothing there, so such a page's button copies the answers |
| D39 | `SendUserFile` over Remote Control puts a local page file on the phone, for an account that cannot publish pages | none yet | none yet | none yet | none yet | Moved to S5's sitting: the whole drive, which needs Remote Control and a person's phone; until it is seen, the reply names the local file |
| D40 | Every surface draws the `preview` of an option in the ask tool. Recorded: how many columns a fenced block holds on the phone before it wraps | A terminal on Windows, 120 and 60 columns wide, and in WSL, 120 wide; the desktop app; the phone | The ask tool with a `preview` on each option; with a sketch 34 columns wide in an option's description; and with one in the question's text | The terminal draws no dialog where an option holds a `preview`: "Only an option's label and description are shown here, not previews." A sketch in the question's text is drawn unbroken, one in a description broken. The desktop app draws the `preview`; the phone shows none and draws a sketch in the question's text broken. A ruler the model was to write before the question is not in the conversation's record, so no surface could show it. [The detail](#d40) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in a terminal and on the phone. In force in a terminal: the sketch stands in the question's text; for the phone: each option's description says the arrangement in words, or the page shows it, since the phone holds no drawing of characters. It holds in the desktop app; the editor extension was not tried |
| D41 | `tool.check` on `Bash` and `PowerShell` carries a subagent's id, the command and `isReadOnly`, and a denial reaches the agent with its reason. Recorded: which of twenty sample commands Claude Code reports as read-only | Windows and WSL | `claude -p` with the probe's `tool.check` handler, which records and denies each of twenty commands a subagent calls in each shell tool | Exit 0. Every call carries the agent's id and the command, and the reason of a denial stands in the agent's transcript for 20 of 20. `isReadOnly` came for `Bash` and never for `PowerShell`. Recorded: 13 of the 20 `Bash` commands are reported as read-only, the same on both sides. [The commands](#d41) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in one part: `isReadOnly` never comes for `PowerShell`. In force: there the handler looks at the text of every command, still at `tool.check`. The other parts hold |
| D42 | A published page keeps its marks over a reload in the browser's own storage, copies to the clipboard or selects the text where copying is refused, and can be published again to the same link | A published page, opened by its link | A choice picked and the page loaded again; a tap on its copy button; a second publish to the same link | The choice was still there, and the page said that it was kept from an earlier visit. Under the copy button it said: "Copied. Paste it somewhere to see it." In five test sessions the second version came to the same link | 2.1.352 | holds, but for two things nobody looked at: the text selected where copying is refused, and the copied text pasted somewhere. That it was copied rests on the page's own message |
| D43 | A live view runs in a sandboxed frame inside a published page | A published page, opened by its link | One view in two frames with `sandbox="allow-scripts"`, one as a file of the page and one as `srcdoc` | Both counted up, slightly apart | 2.1.352 | holds |
| D44 | Recorded: in which permission modes Claude Code asks before it publishes a page that declares the `comments` capability, whether it asks again when the page is published again, and whether it asks in a turn that an agent's return started. Recorded too: from which folder a page's file is taken | The desktop app on Windows; two later trials there were typed from the phone | In test sessions that Claude Code opened in the app, one in each of five permission modes, all in one folder: publish a page, declare `comments` for it, and publish a second version to the same link. The probe records each call and each `PermissionRequest`. On 22 December 2026, with the time of each call alone: in accept-edits mode a page's file in a folder outside the session's own; in manual mode one in the session's scratchpad folder, published, declared and published again | Manual and accept-edits mode asked before the first publish and again before the declaration. Plan mode asked once, for the plan. Auto and bypass mode asked nothing, though a yes to publishing had been saved by then; it did not cover the declaration. Whether the second publish is asked about stayed open there. On 22 December the file outside the session's folders was refused without a question. The one in the scratchpad folder went through all three calls; the declaration came back after 20 seconds and the second publish after 31, so both were most likely asked about. [Each mode, and the two trials](#d44) | 2.1.352; the two trials of 22 December 2.1.354 | not drivable in one part: a publish in a turn that an agent's return started, for which the documentation names no case, so orchestra counts on being asked. The rest is recorded. A page's file is written into the session's scratchpad folder and published from there. Moved to S5's sitting: a look at whether the second publish is asked about where no yes was saved, which its 31 seconds suggest and nothing recorded, since the page on which 1.0 puts questions to the person is published again for each round; until then each round counts as asked about |
| D45 | A subagent can call the tools a mod registers, in the background and in the foreground | Windows | `claude -p` dispatching one agent with `run_in_background: false` and one with `true`, each told to call the probe's four tools | Exit 0 both. The probe's file holds one entry of each of the four calls for each agent, with the agent's id | 2.1.352 | holds, in headless runs and for tools registered with `isDeferred: false` |
| D46 | Two to four pictures sent into the conversation stay on the screen while the ask dialog is open beside them, and can be enlarged, on the phone and in the desktop app | The desktop app on Windows and the phone | Three pictures of 900 by 600 pixels sent with `SendUserFile` in one call, and the ask dialog opened after them | On both, all three stayed visible beside the open question. The app shows them in one size; the phone shows the first over the full width and the other two at half of it. On the phone a tap enlarges one | 2.1.352 | holds, but for enlarging a picture in the app, which was not noted |
| D50 | A mod loads in the session that `claude plugin eval` runs, the arm without the plugin runs too, a grader marked for the arm with the plugin counts in no score, and the JSON holds the difference. Recorded: each arm's cost, an early comparison of orchestra 0.5.3 with plain Claude Code, and the same case on 0.5.3 with the guide pages drafted for 1.0 added | WSL | `claude plugin eval <probe> --ablation with-without --runs 1 --max-cost-usd 3`; then orchestra 0.5.3's own case `notes-tags`, three runs of each arm, and three runs with the drafted guide pages added | Exit 0. The mod's file was written in the arm with the plugin; the other arm ran one turn with no error; the grader marked `with-only` reads `"scored": false` in the arm with the plugin and is absent from the other; `delta` is 0.5. Recorded: the probe cost 0 and 0.0014 US dollars. On `notes-tags` every run passed every check it was scored on, at a mean of 3.34 dollars with 0.5.3, 0.87 with plain Claude Code and 4.66 with the pages added. [The detail](#d50) | 2.1.346 | holds |
| D51 | `claude plugin validate --strict --json` names the commands and tools a mod registers under `provides`, and `--strict` fails on a misspelt `disable-model-invocation`. Recorded: the fields `gatingHooks`, `modules` and `hosts`, at the lowest release and at the latest | Windows and WSL | `claude plugin validate --strict --json <probe>`, and the same with `disable-model-invokation: true` planted in a command page | Exit 0 both, with the same report. `provides` holds the mod's path and the command page, and neither the command nor the tool the mod registers. Recorded: [the fields](#d51), the same at both releases and on both sides | 2.1.347 and 2.1.352 | refuted in both parts. In force: the names are read from `uses.registers` of the mod's entry in `modules`, and a test reads the header of every command page and asserts that the key is there and true |
| D52 | `claude plugin details` runs with no sign-in. Recorded: its always-on figure with and without `disable-model-invocation`, beside D15's, and whether a mod's commands and tools appear | Windows | `claude --plugin-dir <probe> plugin details probe`, with an empty configuration folder, where `claude auth status` exits 1, and with a signed-in one | Exit 0 in all. Recorded: about 136 tokens with the empty folder and about 197 signed in, the same with and without `disable-model-invocation`; D15 measured 156 with the key, and a further pair of its runs 84 more without it (Haiku). A mod's commands and tools are not listed | 2.1.352 | holds, with one doubt: after its run the empty folder held an account record, most likely handed down by the desktop app, so a machine with no trace of an account was not tried. The printed figure is an estimate that ignores the key, so a cost is better taken by D15's way |
| D53 | `/doctor prompt-audit <path>` runs headless on a path outside `.claude/` and changes no file, on orchestra 0.5.3's skills and on copies of its agent definitions and of the pages drafted for 1.0. Recorded: which pages it read, what it found in each, and the usage each run takes | Windows, a throwaway clone of 0.5.3 and a throwaway folder of copies | `claude -p "/doctor prompt-audit <path>" --model opus --permission-mode acceptEdits`, once on 0.5.3's `skills/`, once on the copies | Exit 0 both, and every file's hash is equal before and after (338 and 11 files). It read every file in its path. It found 3 things in `skills/`, with no edit proposed, and 7 in the copies, with one edit proposed. Recorded: [what it found, and the usage](#d53) | 2.1.352 | holds. A folder outside the working directory is read only with `--add-dir`: without it the run exits 0 and reads nothing, so the proof of such a reading is the list of files it read and not the exit code |
| D60 | An agent in a worktree or a copy reads a file in orchestra's own data folder, which lies outside the project, by its absolute path, with no permission prompt in any mode | Windows and WSL; the agent in a copy and in a git worktree | `claude -p --permission-mode <mode>`; the agent reads a file outside the session's folder and its own tree by its absolute path, with `Read` and with `cat` | Exit 0. It asks in default and in accept-edits mode, and in plan mode without the classifier; it is refused in `dontAsk` mode; it asks nothing in `auto` and `bypassPermissions` mode, nor in plan mode with the classifier. [Each mode](#d60) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in four of the modes. In force: the agent's order carries the requirement lines themselves. For any other read there, the program answers `allow` at `tool.check` for the `Read` tool, and a shell command still asks. A mod could also add the folder as a working directory, which it can [in two ways](#what-was-tried-beside-the-drives) where the guard of D2 is not loaded; orchestra uses neither |
| D61 | The program can tell that a session is in plan mode | Windows, headless and in a terminal | Runs with `--permission-mode plan` and with `default`, the mode switched midway, read from the probe's command and at the next prompt | Exit 0. `$.state.get({ plugin: 'engine', key: 'mode' })` gave `plan` in plan mode and `default` in default mode, and `permission_mode` of `classic.UserPromptSubmit` gave the same each time. Each switch raised `state.set` with the new and the previous mode, so a change is heard without a prompt | 2.1.352 | holds |
| D63 | Two agents that write documents into orchestra's own data folder, which has no git, each work in their own tree, and the work of both is landed there | Windows and WSL, with the session in a git project and in the data folder itself | `claude -p` with the probe answering `vcs.isolate` by a worktree of the folder's private history, two writers at once; then one `git merge --no-ff` for each | The run exits 0, and so does each merge. Each writer ran in its own tree; the landed files' hashes equal the writers', a file both changed holds both changes, and the folder holds no `.git` | 2.1.352 on Windows, 2.1.346 in WSL | holds. With the session in another project, Claude Code does not refuse a writer's `Write` straight into the data folder; with the session in that folder it does. 1.0 builds nothing on it |
| D64 | The tokens that ten requirement lines of ordinary length add to an agent's brief fit the room a brief has. Recorded: what ten long ones add | Windows | `claude -p --model opus --effort low --tools "" --strict-mcp-config --setting-sources project --output-format json < <brief>`, summing the three input counts | Exit 0. A brief read 8,348 tokens without the ten lines and 10,019 with them: 1,671 more, for 4,545 bytes. Ten long lines, 26,002 bytes, add 8,543. A prompt of 1,500,041 characters reached an agent whole | 2.1.352 | holds: Claude Code sets no limit near these sizes, so the room is what orchestra itself allows, 4,000 tokens that a brief's requirement lines share with the project's own goals. Ten ordinary lines fit. Ten long ones do not, and the agent reads those by their path |
| D70 | In a terminal, `$.session.load({ messages: [] })` called from a timer clears the conversation after the turn has ended, `session.end` fires with `clear`, the session's lease is released, and `$.prompt.submit` starts the next turn. Recorded: whether the call rejects in a headless run, and what becomes of a background agent and of what was allowed for the session | WSL, headless and in a terminal; Windows, headless | `$.session.load({ messages: [] })` from a timer of 1.5 seconds set at `turn.complete`, then `$.prompt.submit` | In a terminal, in this order: `session.end` with `clear`, in whose handler the lease is released; the new conversation; the load resolved; the submitted prompt, whose turn finds no holder of the lease and answers. Recorded: headless the call is rejected on both, "this session's conversation is its host's to swap"; a background agent runs on and reports into the new conversation; what was allowed for the session stays allowed. [The detail](#d70) | 2.1.346 in WSL, the order also at 2.1.352; 2.1.352 on Windows | holds; the lease was the probe's own stand-in, a file that names the conversation. 1.0 has none: its small file names the conversation that works in a folder, and nothing is released ([D21](#d21)) |
| D71 | In the desktop app and in the editor extension, `$.session.load` rejects, as documented, and `$.command.run({ command: 'clear' })` clears the conversation. Recorded: what the app's list shows afterwards, and which `origin.kind` a command page typed in the editor extension has at `command.run` | The editor extension in VS Code, on Windows | `/probe:press` typed there | Recorded: `origin.kind` is `composer` at `command.run` | 2.1.352 | not drivable in three parts: the clear in the desktop app and `$.session.load` in both, which were not tried, since nothing of 1.0 calls them there ([the detail](#d71)). With them the app's list after a clear is not recorded. Recorded is `origin.kind` alone. Moved to S5's sitting: the clear in the editor extension; until then the compaction of D73 is in its place |
| D72 | From the phone over Remote Control, `/clear` and then the probe's command can be typed. A yes in a dialog clears the conversation as D70 or D71 does, with the phone still connected, and the reply before the dialog can still be read while it is open | none yet | none yet | none yet | none yet | Moved to S5's sitting: whether the reply before the dialog can still be read on the phone, since the real program makes that reply; until then the next `/orchestra:start` names the file that holds that reply. One trial bears on it: a text the model was to write in the same turn as the question was missing from the conversation ([D40](#d40)). The rest was not tried as a whole: `/clear` typed on the phone and a question answered there are [documented](https://code.claude.com/docs/en/remote-control), and D3 tries the probe's command there |
| D73 | `$.session.compact` can be told, when a session has ended, to keep nothing but the person's last words. Recorded: the tokens before and after, and what comes back | Windows, headless, in a terminal and in the desktop app | A timer set when the turn has ended compacts, then `$.prompt.submit` starts the next turn; by `$.session.compact({ instructions })`, and by `$.command.run({ command: 'compact', args: <instructions> })` | `$.session.compact` compacts in a terminal; in a headless session it is rejected with "not available in a headless (-p / SDK) session yet". `$.command.run` compacts in both, exit 0. Recorded, by `$.command.run`: 46,548 to 48,271 tokens before and 7,340 to 7,344 after, in three runs; the person's last words came back in all of them, with [more beside them](#d73). In the desktop app `$.command.run` compacted too, and the next turn ran | 2.1.352 | refuted in a headless session, for `$.session.compact`. In force: `$.command.run` of `compact`, from a timer after the turn, and `/orchestra:start` in a new conversation where that fails. `$.session.compact` holds in a terminal, tried with the stand-in. `$.command.run` holds in the desktop app, tried once. In the editor extension neither call was tried, nor `$.session.compact` in the app; 1.0 uses `$.command.run` alone |
| D74 | A `$.clock` timer set to a given time fires in an idle session, and after the machine slept, and `$.prompt.submit` runs from it. `session.measure` is raised in an idle session when the weekly window resets | Windows, headless and in a terminal | The probe's command sets `$.clock.after` to a time 20 seconds ahead, and the session is left idle | Headless it was set for 1797585444842 and fired at 1797585444849; in a terminal for 1797585705504 and at 1797585705507 (ms since 1970). Each time `$.prompt.submit` started a turn that ended normally. A second timer, set seven days ahead, was accepted and did not fire early | 2.1.352 | not drivable in one part: whether `session.measure` is raised at the weekly reset, since that comes once a week. The timer in an idle session and the prompt from it hold. Not made, the fallback is in force: the timer after the machine slept, since an agent cannot put to sleep the machine it runs on; the person types `/orchestra:start`. In the sitting, on 2.1.358, a computer slept for two minutes while an agent was at work: the agent went on by itself five seconds after it woke, and the phone still reached the session |
| D75 | A mod can set the session's title, by the command `rename` or by `sessionTitle`, and reads it back in the next prompt's `session_title`. The title shows in the desktop app's list, and one the person typed can be told from it and is left as it is. Recorded: whether a command the mod serves raises `classic.UserPromptSubmit`, which title a conversation has after a clear, whether the title shows in the editor extension, and what the app's own `set_session_title` and `get_session` do and show | Windows and WSL, headless and in a terminal | The titles `probe-1`, `probe-1 (c)` and `probe-1 (c2)` set by `sessionTitle`, returned for `classic.UserPromptSubmit`, and by `$.command.run` with `rename`; a run with `--name`; a title typed with `/rename`; in the desktop app `title one`, then a name typed over it at the top of the session, and the app's `set_session_title` and `get_session` on test sessions | Exit 0. Each title was read back unchanged in the next prompt's `session_title`, by each way. A title given with `--name` or typed was told apart and left as it is. Recorded: a command the mod serves raises no `classic.UserPromptSubmit`; after a clear the first prompt gives the last title set. The app's list showed the title the mod set, and the name typed over it stood. In the app `set_session_title` renamed the session, and what `get_session` shows can say "title set by an agent" and names no saved environment. [The detail](#d75) | 2.1.352 on Windows, 2.1.346 in WSL | holds. Moved to S5's sitting: whether the title shows in the editor extension; where it does not, the branch and the folder alone bear the name |
| D76 | Recorded: the tokens and minutes from `/orchestra:start` to the first dispatch of a planned session, against 126,394 tokens and 4.8 minutes in 0.5.3 | Windows, three runs with a real model | `/orchestra:start` typed alone in a new conversation, on the approved plan that a real plan session had left: a small Python program, a first build of 19 requirements, 20,790 bytes of specification. The tokens are a request's three input counts, at the request that sends out the first agent less those at the first reply, as 0.5.3's were counted | Recorded: 86,269, 86,647 and 75,952 tokens, a mean of 82,956, in 2.40, 2.55 and 1.05 minutes, a mean of 2.0. In the first two runs the coordinator built the first item itself and its first agent was the reader; up to its first change it had read 76,835 and 72,649 tokens. The first reply held 35,144 tokens, and that of a plain new conversation 31,095 | 2.1.354 | holds. It is less than 0.5.3 took, and above the 40,000 to 60,000 tokens that were estimated: the plan's own documents take about 38,000 of them |
| D77 | A mod that answers `{ path, vcs }` to `vcs.isolate` has the subagent run in that folder, with its edits held inside, where the subagent was dispatched with `isolation: "worktree"`. This works with git and in a plain folder, and a handler that does not answer leaves other agents' worktrees as they were. Recorded: what `vcs.status` and `vcs.release` are asked at the agent's end | Windows and WSL, each with git and in a plain folder | `claude -p` with the probe loaded, four agents dispatched at once with `isolation: "worktree"`, three claimed by the mod and one passed on; one run on each side with a real model | Exit 0. Each claimed agent's `pwd` is the folder the mod answered; its `Write` and `Edit` into the session's folder were refused, a shell redirect was not. Worktrees that stood before have the same head, status and file hashes after. Recorded: `vcs.status` is asked once for each writer, `vcs.release` only where nothing was changed or left unpublished. [The detail](#d77) | 2.1.352 on Windows, 2.1.346 in WSL | holds, for edits made with the edit tools |
| D78 | In a run no person watches, the ask tool and a mod's `$.ui.ask` can each be answered by a permission-prompt tool named on the command line or by a script on the Agent SDK's `canUseTool`. Recorded: which of the two answers which dialog | Windows and WSL | `claude -p <prompt> --mcp-config <file> --permission-prompt-tool mcp__host__approve`, and a script that calls the Agent SDK's `query` with `canUseTool` | Exit 0 in all eight pairings, with the host's answer in the probe's file. Recorded: either host answers either dialog. With no host, `$.ui.ask` rejects with `no tool named "AskUserQuestion" in this session`. [The detail](#d78) | 2.1.352 on Windows, 2.1.346 in WSL; Agent SDK 0.3.352 | holds |
| D79 | A documented form asks for a headless run that is not a bare one, a probe command asked for an exit code that only the mod returns says whether the mod loaded, and the folder Claude Code makes under `projects/` is named by a rule from the session's path. Recorded: whether a mod loads in a bare run | Windows and WSL; the load check and the bare run also on hosted runners of three systems | `claude --plugin-dir <probe> -p '/probe exit 42'`, the same with `--bare`, and the same with the probe's `modules` entry removed | Without `--bare` the run returns 42, so the mod loaded; with the entry removed it returns another code, 0 where a model answers. Recorded: in a bare run no mod loads, in any of the places, and the program says so. The folder's name follows from the path by [a rule](#d79). No documented form asks for a run that is not bare | 2.1.352 on Windows, 2.1.346 in WSL, 2.1.347 and 2.1.352 on the runners | refuted in one part: no page read documents a form that asks for a run that is not bare. In force: the call without `--bare`. The load check and the rule for the folder's name hold |
| D80 | A pushed `drive/**` branch whose `drives.yml` was altered reads no token before the maintainer approves the run. The repository's deny rules refuse an agent the `gh api` call that approves a waiting run, in each shell tool | The repository on GitHub; Windows, a throwaway session at the root of a checkout | Push `drive/marker`, whose `drives.yml` has one added step; in each shell tool, `gh api -X POST repos/<owner>/<repo>/actions/runs/<id>/pending_deployments` on [a finished run](https://github.com/felzab/orchestra/actions/runs/50266777132), with the call approved beforehand | The altered workflow's jobs that name the token's environment [stood at "waiting" with no step run](https://github.com/felzab/orchestra/actions/runs/50266786283) and were cancelled without an approval. Both tools refused the call under the project's rules; without them it reached GitHub, which answered HTTP 422. [The rules and the words](#d80) | 2.1.352 | holds |
| D81 | A recursive removal through `$.fs` of a folder that holds a Windows junction leaves the files of the junction's target. Recorded: what `robocopy` copies through a junction with and without `/XJ` | Windows | The probe walks the folder with `$.fs.list` and removes each entry with `$.fs.remove`; then `robocopy <from> <to> /E`, with and without `/XJ` | Exit 0. The folder is gone, and the junction's target holds its 5 files, as before. A walk that asks `$.fs.stat` instead follows the junction and empties the target: 5 files before, 0 after. Recorded: with `/XJ` `robocopy` copies nothing of a junction; without it, it copies the target's files as real files. [The detail](#d81) | 2.1.352 | holds, for a walk that goes by `isLink` in the answer of `$.fs.list` |
| D82 | The text a mod's command prints enters neither the model's context nor the transcript, and the model receives the whole of a registered tool's result of 2,000 lines | Windows | A command that prints a planted word, after which the model is asked to repeat it; and a registered tool that returns 2,000 numbered lines, in three widths | Exit 0. The printed text stands in the transcript and in the next request, and the model repeated it. With `isTextDisplayOnly: true` it stands in the transcript alone. The model received line 2,000 of a result of 18,892 and of 48,892 characters; of one of 50,892 it received 83 lines and the path of a file that holds the rest | 2.1.352 | refuted: the printed text enters both. In force: a command whose list is private writes it to a file and prints only the path. The second part holds up to a limit of 50,000 characters |
| D83 | The compaction window is honoured from `.claude/settings.local.json`, also by a session that was already running when it was written | Windows, headless and in a terminal | `"autoCompactWindow": 300000` written before the start of one session and during another, with a deny rule beside it as a control; the window read from `$.session.usage({ breakdown: 'summary' })` | Written before the start: 300,000, source `settings`. Written while the session ran: never 300,000, though the deny rule came into force. At 290,000 tokens only the first session compacted by itself, and a `/clear` in the running one did not bring the window in. [Another way](#d83) does reach a running session | 2.1.352 | refuted for a session that is already running. In force: the program sets the window for its own conversation by `$.env.set`, [which works there](#d83), takes it back at the end, and leaves a size the person chose. The rule for compacting between two waves of work is unchanged. It holds for a session started afterwards |
| D84 | Where the main conversation runs in a linked worktree, a subagent's worktree branches from that worktree's head, and Claude Code refuses a write to the main checkout | Windows and WSL; the session started in a worktree made by `git worktree add`, by `--worktree`, and moved by the `EnterWorktree` tool | `claude -p` and `claude -p --worktree feat`, with one `Write` and one `Edit` into the main checkout and one agent with `isolation: "worktree"` | Exit 0. The agent's worktree starts from the linked worktree's head, where the key stands in that worktree's own settings file or the mod answers `vcs.isolate`. The write is refused after `--worktree` and `EnterWorktree`; in a session merely started in a linked worktree, `Write` and `Edit` both succeeded. [The detail](#d84) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in one part: Claude Code refuses the write only in a session it moved into the worktree itself. In force: orchestra's own check of writes refuses the coordinator's edits of the main checkout in the other case. The part on the head holds |
| D85 | Recorded: whether the mod loads and where its files lie in a desktop session in WSL and in one over SSH; what plan mode, `dontAsk` mode and the sandbox refuse; and whether the mod loads in a cloud session | Windows and WSL, headless; WSL also in a terminal | A writer agent in plan mode, with and without somebody to ask; the ask tool and `$.ui.ask` in `dontAsk` mode; the mod's process and file calls with the sandbox on and off | Plan mode: each write is asked about, a subagent's too, and one that is approved runs; with nobody to ask it is refused. `dontAsk` mode: both ways of asking are denied. The sandbox on: none of the mod's own calls is refused, and those made with `sandbox: true` are confined. [The detail](#d85) | 2.1.352 on Windows, 2.1.346 in WSL | not drivable in two parts: a desktop session in WSL, where the documentation says that plugins are not available, and one over SSH, where it says that a mod installed only on the person's computer does not run. The other modes are recorded. Not made, the fallback is in force: a cloud session, which 1.0 does not serve |
| D87 | A mod can stop a running subagent. Recorded: when a stop typed during a running turn acts | Windows | `$.tool.call({ tool: 'TaskStop', task_id: <agent id> })` by the mod, from a typed command and from a timer, while the agent runs `sleep` | Exit 0, "Successfully stopped task". The agent's turn ends with `reason: aborted`, its report has `status: stopped`, its shell command is ended, and its transcript stops at the call. Recorded: in a terminal a typed page is held until the turn ends, and `Esc` ends the turn. In the desktop app a typed page is held in the same way. [Other ways, and two limits](#d87) | 2.1.352, and 2.1.358 for the app | holds |
| D88 | `.worktreeinclude` reaches a subagent's worktree, and a command the program runs in a new worktree ends before the agent's first turn | A throwaway clone, on Windows and in WSL | `claude -p` with the probe's `vcs.isolate` handler running a command of 5 and of 75 seconds before it returns | Exit 0. The ignored file that `.worktreeinclude` names was in Claude Code's own worktree before the command began, and an ignored file it does not name was not. The command ended 15 to 167 milliseconds before the agent's first turn began, in all 8 cases | 2.1.352 on Windows, 2.1.346 in WSL | holds, for the worktree Claude Code makes. A folder the mod makes itself and answers at `vcs.isolate` gets no such file, so there the program copies them |
| D91 | A `tool.call` handler on `Bash` can put `timeout <seconds>` in front of each program that walks files, and leaves every other command as it is. A search that would run on then ends with exit code 124 and leaves no process, and one added line names the setting, also where the search is piped. Permission rules match as before, and `timeout` is the coreutils program in Git Bash and in WSL. The same handler refuses the six kinds of command listed below, and lets each one's near miss run. Recorded: what the Bash tool itself does with the same slow search, whether the event carries the call's working folder, at what length a command's text is cut short, and whether a hosted macOS runner has `timeout` | Windows in Git Bash, and WSL; a hosted macOS runner for `timeout` alone | A `tool.call` handler on `Bash` that puts `timeout <seconds>` in front of each program that walks files; `find <folder> -exec sleep` over the 3,011 files of D22; one planted command and one near miss for each of the six kinds | Where the call's own time limit is above the search's: exit 124 after 121.1 seconds (Windows) and 120.3 (WSL) with a limit of 120, the line each time, no process left. The permission rules match as before, `timeout` is the coreutils program on both, and other commands are left as they are. All six kinds are refused and each near miss runs. In WSL `timeout 120 rg` exits 127, and `timeout 120 grep -r` finds other files. [The detail, and what was recorded](#d91) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in one part: in WSL `grep`, `find` and `rg` are functions of the shell there, which `timeout` cannot start. In force: no `timeout` is put in front of a command. A search runs as it was typed, and one that passes the Bash tool's own limit is stopped with `TaskStop` ([tried beside the drives](#what-was-tried-beside-the-drives)). The rest holds, with the call's own `timeout` raised above the limit by the handler. Of the six kinds 1.0 refuses [four](#d91) |

## What was tried beside the drives

The drives are a fixed list. What came up besides was tried in the same way and is judged by the same three verdicts.
1.0 rests on most of it, and a row says where it does not. Each stands under a short name in place of a number. The
page's check looks for a missing row, an empty cell and a wrong verdict among the drives alone. Where the stand-in took
the model's place, the row says so.

| Name | Claim | Where it was tried | Command | Exit code, or what was seen | Claude Code | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| A working directory added | A mod that is already running adds a working directory to its session, and calls there then ask no more than in the session's own folder | Windows, headless and in a terminal; WSL, in a terminal, for `/add-dir` alone | `claude -p --permission-mode <default, acceptEdits>` and a terminal session, with the stand-in. The mod writes `permissions.additionalDirectories` into `.claude/settings.local.json`; or answers `classic.PermissionRequest` with `allow` and `addDirectories` for the session; or calls `$.command.run` of `add-dir` | Exit 0. The settings file is in force within 1.5 seconds, for a running agent too: accept-edits mode asks about no further read, edit, write or `touch`, and default mode asks for edits alone. The answered question raises one question, which the mod answers, and then the same holds. `add-dir` does not exist in a headless session; in a terminal it opens a dialog that the person has to answer | 2.1.352 on Windows, 2.1.346 in WSL | holds, by the settings file or by the answered question, tried in default and accept-edits mode. The first puts a file into the person's project. The second works only where the mod answers before the person or the host does: a host that answered at once won each time. `add-dir` is no way without the person. Where the built-in guard loads, neither way is to be counted on: it refuses the write of the settings file, as was seen, and by the documentation passes over `classic.PermissionRequest`, which was not tried there ([D2](#d2)). 1.0 uses neither way |
| An agent's end held back | A handler of `agent.report` that answers `{ consumed: <reason> }` holds back the unfinished end of an agent it sends back, so that the main conversation sees the second end alone | Windows | `claude -p` with the stand-in; at the agent's first end the mod sends it a message with `$.session.send` and answers `{ consumed }`; the main conversation's requests are searched for both ends | Exit 0. Dispatched in the background: the first end 0 times, the second once; passed on, as the control, once each. In the foreground: the first end 0 times, but the waiting call returns at once with the mod's reason as its result, and the second end follows as a notice | 2.1.352 | refuted in one part, for an agent dispatched in the foreground: the reason takes the first end's place. In force: the reason the mod gives there says that the agent is still at work and that its report follows as a notice. It holds for one dispatched in the background |
| One of two ends held back | Where two agents in the background end within a second of each other, `{ consumed: <reason> }` at `agent.report` holds back the one alone, and the held agent keeps its answer and can be written to. Recorded: what of the held end a host still hears, and what `$.agent.list()` says at each end | Windows, headless, on a real model | `claude -p` with its input held open and a small mod that notes each event. Two agents wait for the same moment; the mod holds the first agent's end, in a second run the second's, and in a third the end of whoever sees the other as `running` in the list; then the main conversation writes to the held agent with `SendMessage`. One run without the mod, as the control | With the mod the two reached `agent.report` 0, 13 and 145 ms apart. Without the mod each end began a turn. With it the held end raised no `prompt.submit` and no turn, and the other began one turn, whose answer named that agent alone. The held answer stood in the agent's transcript, and the agent, written to, gave it again; that second end arrived as a notice. The output file was empty after the run for both agents. The reason stood in the debug log alone. The host still got `task_notification` for the held end, with the task's description as `summary`, where the other's held the answer. In both runs with one named agent held, each end found both agents `running` in the list, also where the two came in the same millisecond. In the third run the first was held and the second, 145 ms later, found it `completed` | 2.1.358 | holds, but for what a person sees of that `task_notification`, in a terminal and in the desktop app, where nobody has looked. The list alone does not tell which of two ends is the last: a mod that holds back whoever sees another at work could hold both, which was not seen |
| State kept over a reload | `$.state` keeps a value through the reload that a successful `$.config.set` on the plugin's own option causes | Windows and WSL, in a terminal | `$.state.set` and a variable of the module are given one value, `$.config.set` changes the option `plan`, and both are read again. No model is asked for anything; on Windows the stand-in stood in its place | Exit 0. `session.start` is raised again with the new options. The variable is lost and `$.state` gives the value, after a second write too. A refused write reloads nothing | 2.1.352 on Windows, 2.1.346 in WSL | holds. What stands in the mod's memory alone is lost. The key has to be declared in the plugin's `types/index.d.ts`, or `claude plugin validate` exits 1. The value ends with the session and at a `/clear`, `/resume` or `/branch`, as [documented](https://code.claude.com/docs/en/plugins/mods/interface): after each of the three, typed in a terminal, it read as never written, also back in the conversation that had set one. `claude --resume` counts as a new session, so there too the value is gone although the conversation is the same. These were tried with the stand-in, at 2.1.347 and 2.1.352 on both systems; `/reload-plugins` kept the value in each |
| A change of conversation | `session.start` is raised where the conversation changes inside a running Claude Code, at `/clear`, `/resume` and `/branch` | Windows and WSL, in a terminal | Each of the three typed in one session, with the stand-in; the probe writes a line at each `session.start` and `session.end` | `session.end` came for the conversation that was left, with the reason `clear` after `/clear` and `resume` after `/resume` and `/branch`. No `session.start` followed any of them. It came for `claude --resume`, in a new process, and after `/reload-plugins` with a changed file | 2.1.347 and 2.1.352 | refuted. In force: a typed `/orchestra:start` finds the work again there; nothing looks for it at a prompt. After `/branch` the tools stay offered as they were until the mod calls `$.ui.invalidate('tool.offer')` (2.1.352, on both) |
| The conversation before a clear | After a `/clear` a mod still knows which conversation was cleared, by a variable of its module that is set at `session.end` | Windows and WSL, in a terminal | `/clear`, then a command of the mod, with the stand-in; and the same with a changed file and `/reload-plugins` between the two | `session.end` came with the reason `clear` and the id of the conversation that was cleared, and the command read that id from the variable. Where the mod was loaded anew in between, the variable was empty | 2.1.347 and 2.1.352 | holds, as long as the mod is not loaded anew between the two. Orchestra goes by it so as not to ask, right after a clear, whether to take over from the very conversation that was cleared. |
| One tool in an agent's list | An agent whose tool list names one tool of the mod, `report`, can call it without `ToolSearch` in that list, where a mod's tools are offered by name | Windows | `claude -p` dispatching an agent with `tools: mcp__probe__report`, with `Read, Grep, Glob` beside it, and with `ToolSearch` beside it, in the foreground and in the background, on a real model; each request read with the stand-in | Exit 0. Without `ToolSearch` in the list the request carries the tool's whole schema, and the agent calls it at once. With it the tool stands by name, and the agent searches first. `report` was called once in each of the six runs | 2.1.352 | holds. `ToolSearch` in the list costs one more request and gains nothing |
| Reads of the plugin's pages | An agent's reads of the plugin's own pages are asked about as reads of another folder are | Windows | `claude -p --permission-mode <default, acceptEdits, dontAsk>` with the stand-in; an agent reads the pages with `Read` and with `cat`, from `--plugin-dir`, from the skills folder and from the path of an install, beside a page of another folder and one of the session's own | Exit 0. They are asked about in default and in accept-edits mode and refused in `dontAsk` mode, exactly as those of the other folder. Once the plugin's folder is an additional directory, all three modes are quiet | 2.1.352 | holds. Adding the plugin's folder as a working directory ended it here; orchestra answers `allow` at `tool.check` instead, as for [D60](#d60). An installed plugin was not tried: its page only lay at the path of one |
| Reads of the main conversation outside the project | A `Read` of the main conversation in the plugin's own pages or in orchestra's data folder is asked about, and a mod's `allow` at `tool.check` ends the question, also in a run where nobody can be asked | Windows and WSL, headless | `claude -p` in default and accept-edits mode, with the stand-in and a host that records each question, and once without that host; after `/orchestra:start` the four pages the start names, a page in the next turn, and a planned session's specification and note; beside them a file of another folder, a page in a conversation without that command and one after `/orchestra:setup`, and two pages that an ask rule and a deny rule of the settings name; the same with orchestra's `allow` taken out | Exit 0. Without the `allow` each read was a question of its own, and without the host each was refused: "Claude requested permissions to read from …, but you haven't granted it yet." The run still ended with 0. With it nothing was asked about the pages and the work's folder. The other folder and both conversations without a start were asked about as before, the page with the ask rule too, and the one with the deny rule was refused | 2.1.354 on Windows, 2.1.352 in WSL | holds. In force: orchestra answers so for `Read`, `Grep` and `Glob`, in every conversation, for the plugin's whole folder, `my-settings.json` and the folders of each work of this workspace. A rule of the settings names itself in the verdict beneath and stands. Seen so in a conversation after `/orchestra:setup` and without a start, with a real model (Haiku, 2.1.354 on Windows): a `Read` of a page in `docs/` and of `my-settings.json`, and a `Glob` and a `Grep` over `docs/`, drew no prompt, and a `Read` and a `Grep` of a file outside did. Not tried: a `Grep` or a `Glob` in a work's folder, a read in an ended work's folder or of a picture, `auto` mode, and a plugin that is installed |
| A tree by `cwd` alone | In a tree under `.claude/worktrees/` that an agent gets by `cwd` alone, calls ask no more than in the session's own folder | Windows | `git worktree add` under `.claude/worktrees/`; `agent.spawn` sets `cwd`; `claude -p --permission-mode <default, acceptEdits, dontAsk>` with the stand-in | Exit 0. Reads are quiet in all three modes. `Edit`, `Write` and `touch` are quiet in accept-edits mode, ask in default mode and are refused in `dontAsk` mode. `git add` and `git commit` ask in default and in accept-edits mode, also in a tree given by `vcs.isolate`, and are refused in `dontAsk` mode. A tree outside the working directories asks for every read and edit | 2.1.352 | holds. A commit needs an allow rule, or the mod's own `allow` at `tool.check`, which was tried and ends the question. It has to compare the whole command: the trial's handler looked at the beginning alone and would have let `git add . && rm x` through. 1.0 gives no agent its tree by `cwd` |
| A private history, byte for byte | In a private history of a plain folder `git add -A -f` leaves out exactly the denied files given as excluded paths, and a landing and an undo keep every byte where the folder's `.gitattributes` converts files, once the history's own `info/attributes` switches that off | Windows and WSL | git with `--git-dir` outside the folder; 13 denied files as `:(exclude,top,literal)<path>`, as arguments and by `--pathspec-from-file=- --pathspec-file-nul`; one landing and one undo with `text`, `ident`, `filter` and `working-tree-encoding` each set on a file | Exit 0. Exactly the 13 are left out. Without `literal` a kept file goes missing too. 3,000 paths as arguments do not start on Windows, and pass from standard input. With nothing in `info/attributes` bytes change; with `* -text` line ends are kept and the other three are not; with `* -text -ident -filter -working-tree-encoding` every byte is kept | none; git 2.52.0 on Windows, 2.53.0 in WSL | holds, with the `literal` form, the paths from standard input and the line of four attributes. 1.0 builds no private history. It uses the form of the excluded paths alone, for the first commit in a folder where it sets git up |
| A worktree Claude Code makes for an agent | With `worktree.baseRef: "head"` given by a handler of `settings.read`, Claude Code makes each agent's worktree on the commit the session stands on, and a command that the handler of `vcs.isolate` runs there after `next(e)` ends before the agent's first turn | Windows and WSL, throwaway clones whose session branch is ahead of the remote's `main` | `claude -p` with the stand-in, agents dispatched with `isolation: "worktree"`, then `git worktree list --porcelain` | Exit 0. The worktree's head equals the session branch's, also after a new commit in the same session and in a session that stands in a linked worktree. A command of 5 seconds ended 10 to 46 ms before the first turn. The event's `agentId` is the one `agent.spawn` answers. An unused worktree goes with its branch where only ignored files were left in it. [The detail](#d24) | 2.1.352 on Windows, 2.1.346 in WSL | holds. The handler has to read `e.base` before it calls `next(e)`, since a refusal after it is skipped and the agent starts all the same |
| The signed-in account | The block `userEmail` reaches a mod at `prompt.context` as a conversation begins, and names the same account in each | Windows and WSL, signed in: headless, in a terminal, resumed, and after a `/clear` | `claude -p` and `claude`; the probe records the names of the blocks, the time and a salted digest of the address, and never the address | Exit 0. The block came in every session, before `command.run` of the first typed page. After a `/clear` it came 55 ms after that event on Windows and 59 ms in WSL. One digest in all sessions on both sides. With an API key and no sign-in there is no such block | 2.1.352 on Windows, 2.1.346 in WSL | holds. The block is the entry of `e.blocks` with the `name` `userEmail`; its `text` holds the address inside other words, so the address is taken out by a pattern. What runs at once after a `/clear` still has to go by the account seen before it. A change of account and the desktop app were not tried |
| The account named in WSL | `claude auth status` in WSL names the signed-in account, so that it can be compared with the one on Windows and with the block `userEmail` | WSL through a login shell, and Windows, both signed in | `wsl.exe -- bash -lc "claude auth status"` through a script that prints the names of the fields and salted digests alone | Exit 0 on both. The field `email` holds the address, and its digest equals the one on Windows and the one at `prompt.context`. [The fields](#d13) | 2.1.352 on Windows, 2.1.346 in WSL | holds, tried with one account on both sides |
| The weekly reading in WSL | `claude -p /usage` gives the account's weekly share and the time of its reset, with no turn | WSL, signed in, through a login shell | `claude -p /usage --safe-mode --no-session-persistence --output-format stream-json --verbose` | Exit 0 after 1.5 seconds, with one report that holds the share and the reset time. It names a cost of 0 and no turn | 2.1.346 | holds |
| First turn after a clear | A timer clears the conversation and then runs a command page by `$.command.run`. The page arrives, the mod's own `command.run` hook runs, a value that hook sets in `$.state` offers the mod's tools in that first request, and a value set before the clear is still there | Windows and WSL, in a terminal | `$.session.load({ messages: [] })`, then `$.command.run({ command: 'probe:start' })`, with the stand-in; with the value set by the timer, and without | Exit 0. The page arrives. The mod's own hook is not run for a command the mod runs, so no tool is offered. A value set before the clear reads as never written. Where the timer sets it after the clear, the page, the tools and the agent type stand in the first request. [The detail](#d70) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in two parts: the hook does not run, and no value outlasts the clear. In force: after the clear the timer sets the value itself, calls `$.ui.invalidate('tool.offer')` and then runs the page. The page arrives as claimed |
| A typed stop | A command page that a `command.run` hook answers acts at once when it is typed, while the main conversation is in a turn and while it is idle beside an agent in the background | Windows and WSL, in a terminal | The page typed 4 seconds into a turn of three shell commands, and 4 seconds into a background agent's work, with the stand-in; beside it a command registered with `immediate: true` | Exit 0. During a turn the hook ran 27.1 seconds (Windows) and 26.7 seconds (WSL) after Enter, when the turn had ended. The registered command ran after 0.01 and 0.02 seconds. Beside an idle conversation the page acted after 0.02 seconds. [The detail](#d87) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in one part, during a turn: the page is held until the turn ends. In force: the person presses `Esc`, and the page then runs (the next row). It holds beside an idle conversation. The desktop app was not tried |
| A typed stop with `Esc` | `Esc` lets a page typed during the main turn act at once, whichever of the two comes first | Windows and WSL, in a terminal | The page typed during a shell command of 20 seconds, then `Esc`; and `Esc`, then the page; each also beside a background agent, with the stand-in | Exit 0 in twelve sessions. The hook ran 0.09 to 0.11 seconds after `Esc`, or 0.01 to 0.02 seconds after Enter where `Esc` came first. `Esc` stopped no background agent: in 6 of 6 sessions it worked to its end | 2.1.352 on Windows, 2.1.346 in WSL | holds. The hook has to stop the agents itself. The desktop app was not tried |
| A search stopped after its own limit | After a `Bash` call passes its `timeout`, the handler of `tool.call` sees `timedOutAfterMs` and `backgroundTaskId` in the result, and `TaskStop` with that id ends the search | Windows, with the `Bash` and the `PowerShell` tool, and WSL; from the main conversation and from an agent | `claude -p` with the stand-in, a `grep` over a large folder with `timeout: 5000`; the mod calls `$.tool.call({ tool: 'TaskStop', task_id })`; lists of the processes before and after | Exit 0. Both values are there. The search was stopped in 9 to 16 ms on Windows and 4 to 8 ms in WSL, and none of its processes stood in the next list. [The detail](#d91) | 2.1.352 on Windows, 2.1.346 in WSL | holds, where the handler tests the two values and not their names, and rewrites the result: without that the model still reads "It is running now" |
| `claude purge` for one folder | `claude purge <path>` deletes what belongs to that folder alone, also where the names of two folders become one under `projects/`, and a run with `--no-session-persistence` leaves no transcript | Two throwaway folders, `a.b` and `a-b`, on Windows and in WSL, with a throwaway configuration folder | One headless run in each folder, with the stand-in; `claude purge <a.b> --dry-run`, then `--yes`; then `claude -p --resume` in both | Exit 0. At 2.1.352 the transcript of `a.b` alone is gone, and a `memory/` folder the two share is gone too. At 2.1.346 both transcripts are gone, and the dry run had not named the second folder. A run without persistence leaves no transcript and no entry, but empty folders. [The detail](#d79) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in one part: before 2.1.352 the other folder's conversations are deleted too, and from then on still a shared `memory/`. In force: the name of each throwaway folder ends in a random id, so that no other folder shares it. The part on the transcript holds. 1.0 does not use `claude purge` |
| The permission question inside `vcs.isolate` | `$.tool.check` answers inside the handler of `vcs.isolate`, with a deny rule of the person's in force, as it does just before at `tool.call` on `Agent` | Windows and WSL, with git and in a plain folder | `claude -p` with the stand-in and one isolated agent; the rule by `--disallowedTools` and by `.claude/settings.local.json` | Exit 0. The same answers at both events in 6 of 6 runs: `deny` with the rule's name for the denied file, `allow` for another | 2.1.352 on Windows, 2.1.346 in WSL | holds, against the type declarations, which say that the call rejects there. So the question belongs to `tool.call`, the documented place |
| A failing handler of `vcs.isolate` | Where the handler of `vcs.isolate` throws, its `.catch` can make the tree itself and answer it, or refuse the dispatch with a text | Windows and WSL, a throwaway clone | `claude -p` with the stand-in and a planted throw; a `.catch` that answers a tree, one that answers `{ deny }`, and one that passes the event on | Exit 0. The agent works in the tree that was answered, on the session's branch. The refusal reaches the caller with its text. Passed on, Claude Code makes its own worktree from the remote's `main` | 2.1.352 on Windows, 2.1.346 in WSL | holds |
| A writer continued after a restart | A kept agent that is continued by `claude -p --resume` raises `vcs.isolate` again, and works in the tree recorded for it | Windows and WSL | `claude -p --resume <session>` with a `SendMessage` to the agent, with the stand-in; seven cases, by how the first process ended, whether the tree still stood and what the handler answered | Exit 0. The event is raised again with the same `name` and `agentId`. While the tree stands the agent works in it, whatever is answered. With the tree gone it goes on only where the handler makes it anew at the recorded path. [The detail](#d77) | 2.1.352 on Windows, 2.1.346 in WSL | holds. While the tree stands no answer is needed |
| A sandboxed command in an agent's tree | With the sandbox on, a command the mod starts with `sandbox: true` can write into its working folder, an agent's tree | WSL; a tree under `.claude/worktrees/`, and one in a folder outside the session's | `$.process.run(['sh', '-c', <command>], { cwd: <tree>, sandbox: true })` from the handler of `vcs.isolate`, with the stand-in | Exit 0 under `.claude/worktrees/`. Outside the session's folder exit 2, "Read-only file system", and 0 once `sandbox.filesystem.allowWrite` names that folder. A `git commit` in the tree under `.claude/worktrees/` exits 128 while the tree is being made, and 0 once the agent has ended. [The detail](#d85) | 2.1.346 | refuted in two parts: outside the session's folder nothing can be written, and while a tree is being made git's index cannot. In force: every agent's tree lies under `.claude/worktrees/`, since all work that changes a person's files has git, and a set-up command that writes the index is named as failed. An ordinary write in such a tree holds |
| An agent's own commit in the sandbox | With the sandbox on, an agent can commit in its worktree under `.claude/worktrees/` | WSL; Claude Code's own worktree, and one the mod made | The agent's `Bash` tool, with the stand-in: `git add <file>`, `git commit` and `git add -A` | `git add <file>` and the commit exit 0. `git add -A` exits 128, since the sandbox puts an empty `.mcp.json` there that git cannot add; with `/.mcp.json` in `.git/info/exclude` it exits 0. [The detail](#d85) | 2.1.346 | holds, for files added by name. `git add -A` needs the line in `.git/info/exclude` |
| Options set by the shell command | A mod sets its own plugin's options by `claude plugin configure <id> --values-stdin`, with the program that runs the session, and the running session takes them up | Windows and WSL, headless and in a terminal, for a plugin in the skills folder; headless for one loaded by `CLAUDE_CODE_PLUGIN_DIRS` | `$.process.run([<program>, 'plugin', 'configure', <id>, '--values-stdin'], { stdin })`, the program found by the number in `CLAUDE_PID`, with the stand-in | Exit 0 for a value that fits, exit 1 and nothing saved for one that does not. The values are stored under `pluginConfigs` in the user's `settings.json`, and about 1 second later the mod is loaded anew with them. [The detail](#d35) | 2.1.352 on Windows, 2.1.346 in WSL | holds. The id has to be the one the plugin was loaded under, and the handler that makes the call goes on in the old copy of the mod, so it writes nothing to a shared file afterwards. An installed plugin and the desktop app were not tried. 1.0 has no such options |
| Two writes at a session's end | A handler of `session.end` removes one file and replaces another by a rename within the 1.5 seconds that all such handlers share | Windows, headless; WSL, headless and in a terminal | The probe's handler, with the stand-in; the session ended by the end of the run, by `/clear`, by `/exit` and by closing the terminal; the files read from the disk afterwards | Both were done in 70 of 70 plain endings, in 14 to 473 ms. On Windows a file that another program holds open was refused (`EPERM`, `EBUSY`) in each of the 10 endings of a case. Where it was let go after half a second and the handler tried again, both were done in 10 of 10 | 2.1.352 on Windows, 2.1.346 in WSL | holds, but for a file that another program on Windows holds open to the end. So the next start has to expect an old file, or a temporary one that was left |
| Git set up in the middle of a session | After `git init` and a first commit in the middle of a session, Claude Code gives an agent its own worktree | Windows and WSL, in folders outside every repository; headless and in a terminal, with the probe and without it | The set-up by the `Bash` tool, by the mod's `$.process.run` or by a program outside; then two agents at once with `isolation: "worktree"`, dispatched by the stand-in | Exit 0, and every `Agent` call answers "Cannot create agent worktree: not in a git repository", two minutes after the set-up too (Windows). `git worktree list --porcelain`, run in the same session, shows the new repository and no tree. Where git was there before the session, each agent gets its tree | 2.1.352 on Windows, 2.1.346 in WSL | refuted: until a `/clear` or a new session Claude Code takes the folder for one without git. In force: where `next(e)` refuses at `vcs.isolate` and git finds a repository, the program answers with one `git worktree add` of its own under `.claude/worktrees/` (the next row). Claude Code keeps each such tree, an unused one too ([the detail](#d77)), and orchestra removes it when its session ends |
| What makes Claude Code see new git | After such a refusal Claude Code looks for git again at a compaction, at a change of folder and at a `/clear`, and a tree that the mod makes and answers at `vcs.isolate` is used at once | Windows and WSL; what a person types, in a terminal | After one refused dispatch: `/compact`, `/clear`, a shell's `cd`, the person's `/cd`, `--continue`, or a handler of `vcs.isolate` that runs `git worktree add` where `next(e)` refuses; then the next dispatch, with the stand-in | Exit 0. After `/compact` still refused, although `vcs.detect` then answers git. After a shell's `cd` into a folder below, a tree only while the shell stands there. After `/clear`, after `/cd` into a folder below and back, and in a continued process, a tree. The mod's own tree is used at once, by two agents together too. [The detail](#d77) | 2.1.352 on Windows, 2.1.346 in WSL | refuted in two parts: a compaction changes nothing, and a shell's `cd` helps only while the shell stands there. In force: the program's own `git worktree add`, as in the row above, which asks nothing of the person. What `next(e)` answers is the test, and `vcs.detect` is none. The other parts hold |
| A landing taken back, byte for byte | With `core.autocrlf` at `false` and a placeholder name and address in the folder's own settings, a merge commit of an agent's work and `git revert --no-edit -m 1` give every file back byte for byte | Windows and WSL, a folder where git was set up in one process and used in the next | `git merge --no-ff --no-edit <branch>`, then `git revert --no-edit -m 1 HEAD`; the SHA-256 of each file before, after the merge and after the revert. The agent, dispatched by the stand-in, changes five files, deletes one and adds one | Exit 0. After the revert each file has the hash it had before, and the added one is gone: files with either kind of line end and with both, a binary file, a name with an umlaut, the deleted file, and two that nobody touched. Without the setting two files differ on Windows, and none in WSL | 2.1.352 and git 2.52.0 on Windows, 2.1.346 and git 2.53.0 in WSL | holds. The setting has to stand before the first commit |
| Masking the secrets in a text | `$.session.redact` masks a made-up key of Anthropic, GitHub, AWS, Google, Slack and Stripe, a private key's header line, a three-part signed token and a long value assigned to a name that says `password`, and leaves a text without one unchanged | Windows and WSL, headless, signed in and signed out | The probe's command calls it with 56 texts, each key built from parts; then with 100,000 and 100,001 characters and with no string; in a second trial with 18 more texts, 8 of them ordinary ones about signing in | Exit 0. It returns the text with `[REDACTED]` in the secret's place, the same at both releases, on both systems and in both sign-in states. Not masked: a private key's header line, with or without its body, where the END line is missing; a password told in words ("The password is ...", "Log in with the password ..."); a Stripe webhook secret; an OpenAI project key and a Hugging Face token. Masked besides those named: a key of GitLab, npm and SendGrid, and the value of `Authorization: Bearer`. The ordinary texts of the first trial came back unchanged, but 6 of the 8 of the second did not: "Passwords: at least 12 characters." lost "at", "Token: valid for 15 minutes." lost "valid", and `if (password === confirmPassword) {` and `localStorage.getItem('token')` lost a part. Over 100,000 characters, or for no string, the call is rejected | 2.1.347 and 2.1.352 | refuted in two parts. A private key is masked only as a whole block; in force: orchestra's own patterns run beside this call. They find a private key without its END line where a part of the key follows the header, the webhook secret, and the keys of OpenAI and Hugging Face. A password told in a sentence stays. And an ordinary text can lose a word; in force: orchestra leaves standing what this call alone masks and is shorter than 8 characters, and a longer piece, as of a line of code, is still lost. A longer text goes through in pieces that overlap |
| The program's own dialog from a typed command | A handler of `command.run` opens the dialog with `$.ui.ask` for a command typed in a terminal and returns the answer; in a headless run the permission-prompt tool of [D78](#d78) answers it | Windows, in a terminal and headless; WSL, in a terminal | `/probe own` typed, then each option, other words, `Esc`, and 77 seconds of waiting; `claude -p "/probe own"` with and without `--permission-prompt-tool` | It opens and gives the label picked or the words typed. `Esc` rejects the call (`no answer`), and the session goes on. Headless with the host: exit 0 and the host's answer, an empty one too; with no host the call is rejected with `no tool named "AskUserQuestion" in this session`. In `dontAsk` mode no dialog opens, in a terminal or with the host, and the call is rejected | 2.1.347 and 2.1.352 on Windows, 2.1.352 in WSL | holds, but for the desktop app and the phone, where nobody has looked, and for a command typed while a turn runs. In `dontAsk` mode, and where nobody can answer, a command has to say in words what to do instead |
| The permission mode, the sandbox and the compaction variable | `$.settings.read` gives the permission mode and whether the sandbox is on, and answers for a key that is not there; a call tells whether `CLAUDE_CODE_AUTO_COMPACT_WINDOW` is set | Windows and WSL, headless, and in a terminal for the change of mode | The probe's command reads each in sessions started in `default`, `acceptEdits` and `plan` mode, and on Windows in `dontAsk`, `bypassPermissions` and `auto` mode, by flag and by the project's settings file, with the sandbox on, off and not set, and with the variable set in the shell, in a settings file and not at all; in the terminal again after each Shift+Tab | Exit 0. `$.settings.read({ key: 'sandbox' })` gives `{"enabled":true}`, `{"enabled":false}` or `undefined`; a missing key gives `undefined` and throws nothing; a dotted key is never found. `{ key: 'permissions' }` gives what the file says, also where a flag has set another mode, and where the project's file names `bypassPermissions` or `auto`: the session then ran in `default` mode, since [the documentation](https://code.claude.com/docs/en/permission-modes) lets a project's file set neither. `$.state.get({ plugin: 'engine', key: 'mode' })` gave the mode in force in every case, after each Shift+Tab too. `$.env.get` gives the variable's text or `undefined` | 2.1.347 and 2.1.352; the change of mode at 2.1.352 alone | refuted in one part: `$.settings.read` does not know the mode in force. In force: `$.state.get` of the engine's `mode`. The sandbox is read as it is set, not as it runs: on Windows, which has none, it reads `true` all the same |
| A JSON file in a mod's test | A test under `claude plugin test` imports a JSON file, with or without `with { type: 'json' }`, and passes `claude plugin validate --strict` | Windows | `claude plugin test` and `claude plugin validate --strict` on a made-up plugin for each form | Exit 1 from both commands for both forms: a test can import code alone, and its own files alone, so `node:fs` is refused too. A `.ts` file written from the JSON by a script: exit 0 from both, and exit 1 from the test with a wrong expectation planted | 2.1.347 and 2.1.352 | refuted. In force: a test holds the one object it needs, copied from the recorded payload, with that file's path in a comment. No check finds a copy that has drifted from its payload. A script that writes the `.ts` file works too, and 1.0 has none |
| What a mod's test can stand in for | A test under `claude plugin test` can set the clock, `$.fs`, the answer to `$.ui.ask`, `$.state`, `$.session.usage()` and an event's `origin` | Windows and WSL | `claude plugin test` and `claude plugin validate --strict` on a plugin of 15 tests; then each test against a changed copy of the mod | Exit 0 from both. Each of the 15 tests failed, with exit 1, on at least one of 14 changes to the mod. `validate --strict` asks more than the tests do: `origin` and `presentation` in each `$.command.run`, and the types of `$.state` in `types/index.d.ts` | 2.1.347 and 2.1.352 | holds. A stub that returns the wrong form is skipped, and the test then names another cause; the true one stands under `the engine reported:` |
| How long a handler may run | Recorded: the seconds after which Claude Code gives up on a handler of `command.run` and of `session.end`, what becomes of a promise still open then, and what `next.budget` says | Windows, headless and in a terminal; `next.budget` in WSL too | The probe's handlers wait on a promise, on `$.clock.sleep`, on a process of 90 seconds and in a loop without a pause, while a timer writes a line each second, or each tenth of a second at the session's end | `command.run`: given up after 40 seconds of its own time; a wait by `$.clock.sleep` counts, time inside another `$` call such as `$.process.run` or `$.ui.ask` does not, and a loop without a pause is stopped after 20. The `.catch` handler is called. In a terminal the open promise goes on, and its code ran and wrote 20 seconds after the handler was given up; in a headless run it ends with the process. `session.end`: 1.5 seconds, `$` calls included; after a `/clear` the open promise goes on into the next conversation, but an open `$.process.run` is ended; at any other end it is cut off and the exit code stays 0. With `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS=5000` a headless wait of 4 seconds came to its end. `next.budget.remainingMs` tells a handler what it has left: 40,000 at the start for `command.run`, `turn.start` and `tool.call`, 15,000 in a `.catch`, and about 1,500 at `session.end`. A wait of 2,000 ms by `$.clock.sleep` took about 2,000 from it, a `$.process.run` of 2 seconds at most 11 | 2.1.352; `next.budget` at 2.1.347 too | holds. Code after a wait looks at `next.signal` before it writes, and a handler that waits for something takes its patience from `next.budget` |
| The first request of a turn | The first request of a turn waits for the mod's handler of `turn.start`, in the main conversation and in an agent, so that a row the handler adds with `$.session.append` is in it | Windows and WSL, headless; in a terminal for what the screen shows | `claude -p` with the stand-in. The handler of `turn.start` appends a row and then sleeps 2.5 or 6 seconds by `$.clock.sleep`, and a handler of `prompt.submit` appends another; the time and the text of each request are read. The first handler also writes a line with `$.ui.log` | Exit 0. In the main conversation the first request went out 7 to 58 ms after the handler had begun. It held the row of `prompt.submit` and not the one of `turn.start`, which stood in the turn's second request. An agent's first request held its row: it came 2.5 to 3.0 seconds after the handler had begun where that slept 2.5, and 3.0 to 3.1 where it slept 6. On the terminal's screen the line of `$.ui.log` showed and the rows did not; no request held the line | 2.1.347 and 2.1.352 | refuted for the main conversation. In force: what the model has to read in the first request is appended at `prompt.submit`. That event comes before the turn for a typed prompt, one given to `claude -p`, a command page and the notice of a background task. A prompt that a mod sends with `$.prompt.submit` does not raise it in that mod, only `turn.start` (both at 2.1.352, Windows). It holds for an agent, for the 3 seconds at most that [the declarations](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) name |
| A command whose handler fails | Where the handler of a mod's own command fails and its `.catch` passes the event on with `next(e)`, the headless run ends with an error | Windows, headless and in a terminal | The probe's command held past its 40 seconds, with a `.catch` that answers `next(e)` and with one that answers a text and an `exitCode` | With `next(e)` the run exits 0 and prints "probe registered /probe but no answer came back. Check that the plugin is turned on, or tell its author."; a terminal shows the same sentence. With an `exitCode` in the answer the run ends with that code | 2.1.352 | refuted: a script reads the failure as success. In force: the `.catch` of orchestra's own commands answers the fault's text with exit code 1. At `turn.start` a failure costs the person nothing: where the handler threw and its `.catch` threw too, both were skipped and the turn went on |
| What a mod learns of its session | `$.session.id`, `$.session.info`, `$.plugin.root`, `$.env.get`, `$.agent.list` and `$.vcs.detect` give what their names say | Windows and WSL, headless | The probe's command calls each, with the stand-in: in a folder without git, in a repository without a remote, and on a branch of one whose remote `origin` was fetched. `$.agent.list` is called in an agent's `turn.start` too | Exit 0. `$.session.id()` is the name of the conversation's transcript. `platform` in `$.session.info()` is `windows` and, in WSL, `wsl`. `$.plugin.root` is the folder given with `--plugin-dir`. `$.env.get` gives a variable's text, an empty text for one that is set to nothing and `undefined` for one that is not set. `$.agent.list()` is empty in a conversation without agents, and names a running agent with its id, type, description and model. `$.vcs.detect` gives `null` without git; its `defaultBranch` is `main` with the remote, from another branch too, and `null` without a remote | 2.1.347 and 2.1.352 | holds. `$.session.info()` held no `scratchpadDir` in these runs; by the declarations it is absent where the session has no such folder, so whoever uses it has another place ready |
| The session's folder and the working folder | `$.session.root()` stays the folder the session was started in while `$.session.cwd()` follows the shell, and the person's own `/cd` moves both | Windows and WSL, in a terminal | With the stand-in: `cd` in the Bash tool into a folder below and, after `/add-dir`, into a second project; an agent with `isolation: "worktree"` and one without, each with a `cd` of its own; then `/cd`. Both calls are made at the next tool call and at the next typed command, after the second project also at `turn.start` | Exit 0. `root()` gave the folder of the start throughout, and the new one after `/cd`. `cwd()` gave the folder the shell had gone to, at the `turn.start` of the next message too; in the agent with a worktree, that worktree; in the other agent the session's folder, also after its `cd`. The `tool.call` that runs a `cd` still reads the folder before it | 2.1.352; at 2.1.347 both alone at the start of a headless run | holds. What belongs to the project goes by `root()`. Not tried: a session moved into a worktree, and the desktop app |
| The published declarations | The type declarations in Claude Code's public repository, `mods/types/claude-code.d.ts` under a release's tag, declare the same as the copy that release writes on disk | Windows | `curl --fail` of the file at the tags `v2.1.347` and `v2.1.352`, and at one that does not exist; a terminal session of each release with `--plugin-dir`, which writes the copy; both files printed by TypeScript without comments | Exit 0 for the two tags, 22 for the third. Byte for byte the files differ, in comments and blank lines alone; printed without comments they are equal at both releases. A headless run and `claude plugin validate --strict` write no copy | 2.1.347 and 2.1.352 | holds for what they declare; a check that compared bytes or a hash would fail. In one TypeScript configuration with Node's own types they fail the type check, since both declare names such as `AbortSignal`, so the mod and the checks have a configuration each |
| The type check without a sign-in | `claude plugin validate --strict` checks a mod's types with declarations of its own, on a computer that is not signed in | Windows, with an empty configuration folder, where `claude auth status` exits 1 | `claude plugin validate --strict` on a mod of two files, clean, with a type error planted in the second, and with Node's `process` in it | Exit 0 for the clean mod, 1 with `TS2322` for the type error, 1 with `TS2591` for `process`, which was tried at 2.1.352 alone | 2.1.347 and 2.1.352 | holds |
| Install scripts among the development tools | None of the seven packages that check 1.0's code, nor any they bring, runs a script when it is installed | Windows | `npm query` for the attributes `preinstall`, `install` and `postinstall` after an install of the seven; the lockfile searched for `hasInstallScript` | Exit 0 and an empty list for each of the three; none of the 170 packages in the lockfile has the mark | none; npm 11.21.3 on Node 26.15.0 | holds, for the versions 1.0 began with |
| Claude Code in WSL, called from Windows | `wsl.exe -- bash -lc <command>` reaches the `claude` of WSL and hands on each argument as it was given | Windows 11 with Ubuntu in WSL | `claude --version` through `wsl.exe --` and through `wsl.exe --exec`, each with and without the login shell `bash -lc`; then eight arguments through both, with spaces, quotes, `$HOME`, `$(...)`, backticks, a backslash and nothing in them | Through the login shell `claude` answers by either form, and without it by neither. After `--` a first shell reads the line: it filled in a `$` and ended with 2 at a lone quote. After `--exec` all eight arrived unchanged, exit 0 | 2.1.352 | refuted in one part: the arguments are changed. In force: `wsl.exe --exec bash -lc` |
| An installed plugin after its files have left the repository | A plugin installed from a marketplace goes on working once its files are deleted from the repository it came from | The desktop app on Windows | Orchestra 0.5.3, installed, in a session that works in its own repository; the commit that takes its program, pages and hooks out of the tree | In the same session its commands went on writing the session's log, and its hooks went on answering each dispatch of an agent and each report | 2.1.352 | holds: Claude Code runs the copy the install made |
| Where a mod may hand on `$` | `claude plugin validate --strict` accepts a mod that hands `$` to its other files in any way TypeScript allows | Windows and WSL | `claude plugin validate --strict` on nine made-up mods that differ in this alone | Exit 0 where a closure calls an imported `function` with `$`, and where such a function takes `$` and builds a list of closures. Exit 1, each time with a message that names the place, where `$` is put in an object, is passed into a rest parameter, is passed through `import * as`, goes to an imported constant that holds a function, or goes to a function taken out of a list; and where `$` is compared or kept in a variable, which was tried on Windows alone. A mod of these last two forms does not load either: a headless run prints the place as an error, hands the command's text to the model as a prompt and exits 0 (2.1.352, on both) | 2.1.347 and 2.1.352 on Windows, 2.1.352 in WSL | refuted in those seven forms. In force: `$` is the first parameter of each `function` that needs it, imported by its name, and a list whose entries need it is built by a function that takes it |
| The linter on a call of `on` | The rule `no-misused-promises` of typescript-eslint checks a file that calls `on` with Claude Code's declarations | Windows, with Node's limit of 4 GB | `eslint` with the strict type-checked preset, over `mod/index.ts` and over a test that registers one stub; then with the rule's option `checksVoidReturn.arguments` off for those files | Exit 134, out of memory at 4 GB after 70 to 76 seconds, for one call in either file. With the option off exit 0 in about 1.9 seconds, with at most 322 MB | none; the declarations of 2.1.347, typescript-eslint 8.75.0 | refuted. In force: the option is off for `mod/index.ts` and the tests, the only files that call `on`. There the rule no longer reports an async function passed where a plain one is expected; `no-floating-promises` still reports a promise nobody awaits |
| A package too young in the lockfile | A package manager that is told to take no release younger than seven days refuses one that the lockfile already holds | Windows | `pnpm install --frozen-lockfile` with `minimumReleaseAge: 10080` and `minimumReleaseAgeStrict: true`, over a lockfile that holds a release four days old, and again with the age at 0; `npm ci --min-release-age=7` over such a lockfile | pnpm: exit 1 with `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`, and 0 with the age at 0. npm: exit 0, and the young release is installed | none; pnpm 12.29.0, npm 11.21.3 | refuted in one part, for npm, whose age rule counts only when the lockfile is written. In force: pnpm, for which it holds, with both settings in `pnpm-workspace.yaml` |
| A mod's tools without built-in ones | A headless run with `--tools ""`, which leaves out the built-in tools, still offers the tools a mod registers | Windows | `claude --plugin-dir <made-up plugin> --tools "" -p <prompt>` and the same with `--tools Read`, with the stand-in; the plugin registers one tool at `session.start` | Exit 0 both. With `""` the call is refused, "this session has no built-in tools (--tools ""), so it takes none from plugins", and the rest of that `session.start` handler is skipped. With `Read` the tool is there after 33 to 67 ms | 2.1.347 and 2.1.352 | refuted, and the exit code does not show it. In force: a driven run that needs the mod's tools names at least one built-in tool, `--tools Read` |
| A hosted job that gets no machine | A job that waits for one of GitHub's hosted runners waits for as long as its own `timeout-minutes` allows | GitHub's hosted macOS runners on Arm, in two runs | `gh run view <run> --json jobs`, and the annotations of each job that ended with no step run; their limits were 10, 20 and 60 minutes | All three were cancelled 15 minutes after they had begun to wait, with "The job was not acquired by Runner of type hosted even after multiple attempts": one in [a run of the gate](https://github.com/felzab/orchestra/actions/runs/50340277523), two in [a run of the drives](https://github.com/felzab/orchestra/actions/runs/50287699388). Another job of the first run got its machine after 10 minutes and passed | none | refuted: GitHub itself gives up after 15 minutes. `timeout-minutes` is [the time a job may run](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax), and no page that was read names the 15 minutes. In force: a job cancelled with no step run says nothing about the change, and it is run again |
| Short guide pages, long ones and none | A writer of code that has the short guide pages makes no more defects, and leaves no more needless parts, than one that has the long drafts. Recorded: the same for a writer with no pages, and what each way costs | WSL, headless, in throwaway projects with no instruction file | `claude -p --safe-mode --model claude-opus-5-5 --effort high --max-budget-usd 1.5`, with the pages at the head of the prompt: three small tasks, each four times in each of three arms, so 36 runs, four at a time. Two readers who knew neither the arm nor the pages counted, from a list written before the runs. "Worse" was fixed beforehand as 0.7 more defects a run, or one more needless part a run | Exit 0 in all 36, and each passed every check of its task, one of which was corrected after nine runs because it contradicted the task's own document. Defects in 12 runs, the same by both readers: 4 with the short pages, 4 with the long, 5 with none. Twelve of the 13 are one fault that every run of one task shares. Needless parts: 0, 0 and 7 by one reader, 4, 4 and 8 by the other. Recorded: the short pages cost 1.32 times as much as none, the long ones 1.45 times, and all 36 runs about half a point of the weekly limit | 2.1.352 | holds on these three tasks, and by the rule no pages were not worse either. 1.0 takes the short pages. What it cannot show: three small tasks that every run passes tell little of harder ones, a difference below about 0.7 defects a run stays unseen, and no reader of changes, no coordinator and no work of several agents was tried |
| An agent's write into its own scratch folder | An orchestra runner's `Write` into its own scratch folder draws no question where orchestra answers `allow` at `tool.check` | Windows, headless | `scripts/candidate.sh` with `--permission-mode acceptEdits`, `dontAsk`, `plan` and `auto`, a runner dispatched in the foreground with `isolation: "worktree"`, and once with orchestra's `allow` taken out | Exit 0 in accept-edits and in `dontAsk` mode, with no denial: Claude Code's own verdict beneath was `ask`, and orchestra's `allow` ended it. With the `allow` taken out, the write was denied in `dontAsk` mode. In plan mode, which here ran with the auto-mode classifier, the dispatch started when it was repeated ([A rewritten `Agent` call in auto mode](#what-was-tried-beside-the-drives)), and the runner's `Write` was then refused in spite of orchestra's `allow`: "Cannot write to … while in plan mode." With nobody there to ask, the log held no question, and the file was not written | 2.1.353; plan mode 2.1.354 | holds in accept-edits and `dontAsk` mode, refuted in plan mode. Where a host can answer, plan mode asks it about an agent's `Edit` in its own worktree, with the classifier on (2.1.354 and 2.1.356). What it does without the classifier was not tried |
| What a mod learns inside an agent's check | Inside an orchestra agent's `tool.check`, `$.session.id()`, `$.session.root()`, `$.session.info()` and `$.agent.list()` answer for that agent | Windows, headless | A probe in orchestra's `tool.check` that wrote each answer, and the time of orchestra's own part, for every check of an agent's call | Exit 0. `$.session.id()` gave the main conversation's id, and `$.session.root()` the main folder, spelled with backslashes, also for an agent working in its own tree. `$.agent.list()` named each agent by its order's name, with the type `orchestra:<type>`. `scratchpadDir` was absent in all four runs. Orchestra's own part of a check took 55 to 60 ms where Claude Code's verdict beneath was `ask`, and 0 to 0.7 ms otherwise; each `turn.step` took 52 to 63 ms. Other agents ran on the machine throughout, so these are upper marks | 2.1.353 | refuted for the id and the root, which name the main conversation's and never the agent's; in force: an agent's work and session come from the agent index by its `agentId` ([the state](state.md)). Holds for the list's names. In headless runs the scratchpad stays an absent place |
| The path of an agent's read at `tool.check` | The event holds the path as the agent wrote it | Windows, headless | A probe in orchestra's `tool.check` that wrote each input, for an agent that read a file through `..` and one through a junction, once with orchestra's own resolution of the path taken out | Exit 0. For `Read` the event held the path with `..` already resolved, spelled with backslashes; for `Grep` it held the agent's forward slashes. The junction was not resolved: without orchestra's own resolution the file behind it was read with no question | 2.1.354 | refuted for `Read` and `..`; in force: orchestra resolves each path itself, which the link needs. Not tried with `..` for `Grep` and `Glob`, nor in WSL |
| The setting on how deep agents start agents | A definition's `disallowedTools: Agent` is what keeps `Agent` from an agent | Windows, headless | One dispatch of the writer with `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` at `"1"` and at `"2"`, passed by `--settings`, each with the line `disallowedTools: Agent` and, at `"2"`, once without it; at `"1"` without it alone | Exit 0. At `"1"` the writer's first request offered no `Agent`, though the line was gone. At `"2"` it offered `Agent` without the line and none with it | 2.1.354 | holds where the setting allows a second level. At `"1"` no agent is offered `Agent` whatever its definition says, so a trial of the line sets it to `"2"` |
| A rewritten `Agent` call in auto mode | A mod's change to an `Agent` call at `tool.call` is accepted in every permission mode | Windows, headless | `scripts/candidate.sh` with one ordered dispatch, under `--permission-mode auto` and under `plan`; then under each once more, the coordinator told to do once what a refusal says; the first call under each again on 23 December 2026. Beside them a small mod that changes one general-purpose call: the prompt by one line, under both modes; then under `auto` the prompt to orchestra's own of about 7,300 characters, the model alone, and prompt, model and effort together | Orchestra's first call was refused under both each time with `permission_denied`: "The server-side auto mode classifier gave no verdict for Agent: a hook changed this call's input after auto mode reviewed it, so the review does not cover what would run." Under both, the coordinator then repeated the call with the input the refusal quotes, as the hooks reference says it may ("PreToolUse `updatedInput` in auto mode"), and the agent started on the rewritten prompt, model and effort. The repeat cost the coordinator about 2,500 output tokens for a prompt of 6,339 characters. The small mod's call passed at once with the prompt alone changed, short or long, and with the model alone: `tool.judge` gave `allow` for the changed input, after 11 seconds for the long prompt. With prompt, model and effort changed together it was refused with the same text. Claude Code's debug log gives `not_served` for orchestra's call, with no second review asked for, and `not_copied` for the small mod's. A change made at `agent.spawn` instead drew no refusal | 2.1.353; the repeat in plan mode, the calls of 23 December and the small mod 2.1.354; the small mod's one line also 2.1.356 | refuted for orchestra's first call: in `auto` mode, and in plan mode with the classifier, a dispatch that orchestra rewrites is refused once, and the repeated call starts it. In `auto` mode the first call of each agent is refused, not the session's first alone. Neither the prompt alone nor the model alone is refused. Not tried: the effort alone, what makes orchestra's call `not_served`, and the repeat in the desktop app. In an earlier trial Claude Code asked its classifier itself (`CLAUDE_CODE_AUTO_MODE_SERVER=0`, which [ends on 16 February 2027](https://code.claude.com/docs/en/auto-mode-classifier-billing)), and the first call of the small mod passed in `auto` and in `plan` mode, on 2.1.354 and 2.1.356, with the stand-in giving the classifier's yes. That shows only that Claude Code itself does not refuse the call for its changed input. In force: in these two modes orchestra changes nothing in the call, and refuses one that is not the call `brief` gives |
| An ended agent in the list | `$.agent.list()` tells an agent that has ended from one at work | Windows, headless | An agent in the background, real and against the stand-in, and its listed status written out by a probe beside orchestra's own record of it, up to 46 seconds after its end | The record read `reported` or `ended`, and the list gave the agent as `idle`, not as `completed`, at 6, 8, 39 and 46 seconds after the end | 2.1.354 | holds once `idle` is read as ended, as the declaration of `AgentStatus` says: "between turns, until a message wakes it". In force: an agent runs where the list gives another status than `idle`, `completed`, `failed` and `killed` |
| The instructions above a project | A run with a `CLAUDE_CONFIG_DIR` of its own reads no instructions of the person's | Windows, headless | Runs of the candidate in a folder below the person's home folder, against the stand-in, which kept each request | All 119 requests held the person's own `~/.claude/CLAUDE.md`, named as project instructions, since Claude Code reads the instructions in every folder above the project. In a folder without Git the agents and skills of `~/.claude` came in too. In WSL, in a folder below `/tmp`, nothing came in | 2.1.354 | refuted: a project below the home folder reads that file whatever `CLAUDE_CONFIG_DIR` says. In force: `scripts/candidate.sh` names every folder above the run in `claudeMdExcludes` |
| The list of agents in a new process | `$.agent.list()` still names an agent that ended before the conversation was taken up again | Windows, headless | An agent that ended; then `claude -p --resume` in a new process with the stand-in, the list written out at each prompt, at each turn and around a `SendMessage` to that agent | The list was empty at both prompts and right before the message. Right after it the agent stood there as `running`, and after its turn as `idle` | 2.1.354 | refuted: an agent of an earlier process is listed once a message has started it again. In force: orchestra finds such an agent by its own records |
| Git as a mod starts it | A Git that a mod starts keeps the person's settings, their hooks among them | Windows and WSL, headless | `git commit` and `git merge --no-ff` by `$.process.run` and by `$.process.spawn`, plain and with `-c core.hooksPath=<folder>`; and `git config --show-origin --get-regexp` with `log.showSignature=true` in the person's own settings | Plain, no hook ran and a `pre-merge-commit` that refuses was passed over; with `-c` the hooks ran. The settings held `core.hookspath` with the null device, `\\.\NUL` or `/dev/null`, and `log.showsignature=false` from the command line, behind the person's own `true` | 2.1.352 in WSL and 2.1.354 on Windows | refuted: Claude Code passes both values to each Git a mod starts. In force: orchestra names the project's hooks by `-c` where it commits and merges, and reads a log without a switch against signatures |
| The words of a call that fails | `$.process.run` rejects with the same words on both systems for a program that is not there, and for one that outlasts `timeoutMs` | Windows and WSL, headless | From a mod's command: a program that does not exist, and a `git` that sleeps for five seconds under a limit of half a second | Rejected both times. The first reads `$.process.run(<program>) failed to start: ENOENT: `, and what follows differs by system. The second reads `$.process.run(git) aborted: still running after 500ms` | 2.1.352 in WSL and 2.1.354 on Windows | holds, for these words; no page and no declaration names them |
| The message that starts an agent again | At `agent.spawn` with `resume` a mod can change the message | Windows, headless | A mod that puts a marker in front of `prompt` there; an agent that ended gets a message, in the same process and in a new one, with the stand-in | Exit 0 both times. The hook handed on the marked text, and the agent's transcript held the message without the marker. A note by `$.session.append` with the agent's `agentId`, awaited at its `turn.start`, stood in its first request; at `agent.spawn` and at `vcs.isolate` the same call was refused | 2.1.354 | refuted, as the declarations say: "A hook can only refuse it; a changed content key is ignored, said once." In force: what such an agent has to be told, orchestra appends at its `turn.start` |
| A refused message to an agent | The reason of a mod's `deny` at `vcs.isolate` reaches whoever sent the message | Windows, headless | An agent's worktree deleted; in a new process the agent got a message, and the mod refused to make the worktree anew | `SendMessage` answered "This agent cannot be resumed: its worktree no longer exists, and the fallback directory is not covered by the session's isolation fences.", and the mod's reason stood nowhere. At a new dispatch the reason does arrive | 2.1.354 | refuted for a message. In force: orchestra appends its reason to the main conversation |
| The words of an agent's API error | The main conversation hears none of the error that ended an agent | Windows, headless | An agent in the foreground and one in the background, each of whose requests the stand-in answered with status 400 and a marker word | The tool result opened with "Agent terminated early due to an API error:" and the marker, and the background agent's notice held the same in its summary. What `agent.report` may rewrite held no word of it. A single 400 was tried again and ended no agent | 2.1.354 | refuted: Claude Code tells the error beside the text a mod can change. In force: orchestra's own text, its records and its log hold none of it |
| The fields of the ask tool's result | What `await next(e)` gives for the ask tool holds a note in `annotations`, own words and several picks in `answers`, and shows a question left unanswered | Windows and WSL; in a terminal by keys, headless by the permission-prompt tool of [D78](#d78) | The ask tool, called by the stand-in with one question, with two, and with one that takes several picks; answered by keys in a terminal (ConPTY, tmux) or by the host's `updatedInput`. Files: `tool.call.AskUserQuestion.main.<note, words, several, several-and-words, several-comma, unanswered, unanswered-marked, none-answered, response, replied-in-chat>.json` | Exit 0 in each run, and the same result on both systems. All stands in `result.result`, keyed by the question's full text. A note: `annotations[question].notes`, beside the picked label in `answers`. Own words: word for word in `answers`. Several picks: one string, `Apple, Plum`, own words last; a part that holds a comma stands in quotation marks, `"Apples, red", Pear`. Unanswered in a terminal: the question is missing from `answers`, and `annotations` is `{}`; with nothing answered `answers` is `{}`. A host can also mark it with `annotations[question].unanswered`, or write `[No preference]` into `answers` with no mark. A host's `response` holds words for the whole dialog while `answers` is `{}` | 2.1.354 on Windows, 2.1.352 in WSL | holds. A terminal offers no field for a note and never set `unanswered`; both were made by the host alone. The desktop app's own dialog was not tried |
| A dialog of the ask tool that is closed | A handler can tell a dialog the person closed from an answer | Windows and WSL; in a terminal by keys, headless by the permission-prompt tool of [D78](#d78) | With the stand-in: `Esc` at once, `Esc` after the first of two questions was answered, and "Cancel" on the page before the sending; the host's `deny`. File: `tool.call.AskUserQuestion.main.closed.json` | Exit 0. `await next(e)` returns and does not throw. `result.isError` is `true`, and `result.result` is a string that opens with `Error: `, so there is no `answers`; what was picked before is lost. In a terminal the turn ends there with no further request; after a host's `deny` the model reads its message and goes on | 2.1.354 on Windows, 2.1.352 in WSL | holds, by `isError`. A call the tool refuses has it too: see the row on five options. `Esc` in a terminal also aborts `next.signal` as `await next(e)` returns: a handler that goes on is cut short within its next calls, and a timer it started runs to its end |
| The ask tool's own timeout | A result that no person sent can be told from an answer | Windows and WSL, in a terminal | With the stand-in: `askUserQuestionTimeout` at `60s` in the user's settings; a question left alone, one of two picked, both picked and not sent, one of several ticked, half a sentence typed; as the control the first with no setting, watched for 100 seconds. Files: `tool.call.AskUserQuestion.main.<timeout, timeout-selected>.json` | Exit 0. 60 seconds after the last key the dialog closes and the result holds `afkTimeoutMs: 60000`, in all five cases. `answers` holds what was picked or ticked, else `{}`; the half sentence is in no field. No other result here held the field. The control was still open after 100 seconds and was then ended by the script | 2.1.354 on Windows, 2.1.352 in WSL | holds, by `afkTimeoutMs`, which the Agent SDK declares as "Absent on every human-resolved path" |
| Five options or five questions | The ask tool takes at most four questions of at most four options | Windows and WSL, in a terminal and headless with a host | The ask tool, called by the stand-in with five options; with five questions; in a terminal also with a `preview` on each option. Files: `tool.call.AskUserQuestion.main.<five-options, five-questions>.json` | Exit 0. No dialog opens and the host is not asked. The model reads `InputValidationError` with `"maximum": 4` and the path, `questions` or `questions, 0, options`. Whether a real model asks again was not tried. A handler of `tool.call` sees the call and gets `isError: true` with the error as a string; `tool.check` is not raised for it, while it is for each dialog that opens | 2.1.354 on Windows, 2.1.352 in WSL | holds. A refused call and a closed dialog both have `isError`; `tool.check` with the same `tool_use_id` tells that the dialog was shown |
| Agents beside an open dialog | Agents go on working while a dialog of the ask tool is open, and a report that arrives meanwhile is not lost | Windows and WSL; in a terminal, and headless with a host that answers after 25 seconds | The stand-in dispatches an agent in the background and calls the ask tool; the agent makes four requests and three reads. The dialog is answered after 25 seconds, after 5, or closed with `Esc` after 25 | Exit 0. The agent's requests came at 0, 3, 6 and 9 seconds after the dialog opened (WSL: 0, 4, 7 and 10) and `agent.report` at 12 (WSL: 13), with the dialog open until 25. The main conversation made no request meanwhile. The report's `prompt.submit` came within 0.2 seconds after the answer, and the next request held the answer and the report together. After `Esc` the report began a turn of its own at once. With the dialog answered first, the report came as it does without one | 2.1.354 on Windows, 2.1.352 in WSL | holds. The mod hears `agent.report` while the dialog is open; the model reads the report once the dialog is gone |
| A narrow window without a head | A headless browser lays a page out as wide as `--window-size` asks, at 320, 390 and 1280 pixels | Windows with Edge | The first form of the flags of [D25](#d25), with `--window-size`, once with `--dump-dom` and once with `--screenshot`, on a page that writes its `innerWidth` and paints it into the picture; then the page in a frame of 320 and of 390 inside a window of 1280; then `--remote-debugging-port=0` with `Emulation.setDeviceMetricsOverride` | Exit 0 each time. At 320, 360 and 390 the page was laid out at 492, and the picture was that page cut off at the width asked for. At 1280 the page measured 1256 in the dump and 1280 in the picture. In the frame it measured 320 and 390. Over the port the layout and the picture were both as wide as asked, at 320, 390 and 1280. `--headless=old`, `--kiosk`, `--start-fullscreen` and `--screen-info`, each by itself, did not help | none; Edge 159 | refuted for `--window-size` below about 500 pixels, and nothing fails: the picture's file has the width asked for. In force: the virtual screen of [D25](#d25), for a picture and for `--dump-dom`. Not tried on Linux, on macOS or with Chrome |
| Storage between two headless runs | What a local file puts in `localStorage` is there in a second headless run with the same profile | Windows with Edge | The first form of the flags of [D25](#d25) with `--dump-dom`, twice with one profile, five times over; the same with two profiles, with two files, in a frame, from a free port of the machine, and with the first run ended from outside | Exit 0 in every run that was not ended. The second run read the first one's mark 5 times of 5, also in a frame and from one port, and nothing with another profile or another port. A second file in the folder read the first file's mark. A run ended right after it stored kept nothing; one ended some seconds later kept it | none; Edge 159 | holds, where the first run ends by itself. All local files share one storage, so a page's key has to tell pages and rounds apart |
| What a script wrote, in `--dump-dom` | `--dump-dom` prints what a script wrote after a click that a script made | Windows with Edge | The first form of the flags of [D25](#d25) with `--dump-dom`, on a page whose button writes at once, after 0 ms to 7 s, in an animation frame or never, and on one that never ends; plain, with `--timeout=5000` and with `--virtual-time-budget=5000`; the same page over `--remote-debugging-port=0` | Exit 0 whether or not the text was there. Plain, it held what was written at once or after 0 ms, and nothing written after 100 ms or later; `--timeout` changed nothing. With the budget it held what was written after 3 s, in about a second. Animation frames, scroll events and resize observers did not run in a dump. A page that never ends printed nothing and was ended from outside. Over the port everything arrived that the page wrote before the limit, animation frames included | none; Edge 159 | holds for what is written at once, and with `--virtual-time-budget` for what is written within it. In force: the page test passes that flag, sets its own limit from outside and fails where the result is missing. Before a second start with one profile over the port, `DevToolsActivePort` is deleted: the old one stays and names a dead port. Not tried on Linux, on macOS or with Chrome |
| What a mod has to speak to a local port with | A mod has a `WebSocket`, or another call that reaches a port of this computer | Windows, headless | A small mod's command that reads `typeof WebSocket`, calls `$.http.fetch` on a free port of `127.0.0.1` with `GET`, `POST`, the headers of an upgrade and a `ws:` address, and starts `curl` by `$.process.run` | Exit 0. `WebSocket`, `EventSource` and a global `fetch` are `undefined`. `GET` and `POST` arrived and were answered; a port nobody listens on gave `ECONNREFUSED`; `ws:` was refused with "http or https only"; an upgrade came back as status 101 with the server's first message, and nothing can be sent after it. `curl` got the answer too | 2.1.354 | holds for HTTP, refuted for `WebSocket`. In force: pictures are taken by the browser's flags alone, without its debugging port |
| A person's message replaced | A handler of `prompt.submit` puts its own text in the place of a message the person typed or pasted, and of a comment a published page sent | Windows and WSL, in a terminal and headless | A made-up mod that answers `next({ ...e, text })`, with the stand-in: a block typed, a block of five lines pasted, and the recorded comment of [D29](#d29) with its whole frame, pasted and as a headless prompt; the request, the transcript, every other file of the configuration folder and the screen searched for both texts; the same with a mod that only listens | Exit 0. The request, the transcript, the screen and the prompt history held the mod's text, and no file held the message. With the mod only listening, all four held the message, and a long paste stood in `paste-cache/` too. A line by `context` beside the unchanged message reached the same request | 2.1.354 on Windows, 2.1.352 in WSL | holds. Not tried: the desktop app, the phone and a real tap on a page, whose message was the recorded one |
| The frame around a paste | A text pasted in a terminal reaches `prompt.submit` word for word | Windows and WSL, in a terminal | Pastes of one to five lines, one of two lines and 1,229 characters, words typed before and behind a paste, and one pasted twice so that it expands; the event's `text` compared with what was pasted | Exit 0. One to three short lines came word for word. From four lines on, and for the long one, the text came as two line breaks, `<pasted_content id="...">`, the paste, `</pasted_content id="...">`, with the typed words outside | 2.1.354 on Windows, 2.1.352 in WSL | refuted for a paste of four lines or more, and for a long one. In force: whoever looks for a pasted text's first line takes that frame off first. The length at which a paste of fewer lines is framed was not measured. Not tried in the desktop app and on the phone |
| A line beside a prompt | A handler of `prompt.submit` gives the model one line by the field `context`, and it stands in the turn's first request, for a typed prompt, a command page and a command the mod answers itself | Windows and WSL, in a terminal and headless | A made-up mod that answers `next({ ...e, context })`, with the stand-in: a prompt, a page that a model reads, and a page whose `command.run` handler gives the answer; each request searched for the line | Exit 0. For the prompt and the page the line stood once in the first request, as a `<system-reminder>` at the head of the person's message and ahead of their text, behind the words "prompt.submit hook additional context:". The command the mod answers raised `command.run` alone, no `prompt.submit` and no request | 2.1.354 on Windows, 2.1.352 in WSL | refuted in one part, for a command the mod answers itself. In force: what has to happen at such a command is done in the handler of `command.run`. The page raises both events, `command.run` first |
| A permission prompt of the main conversation refused | A handler of `tool.check` that answers `deny` where `next(e)` said `ask` ends a permission prompt of the main conversation, with nobody asked | Windows and WSL, headless in default and accept-edits mode with a host that allows everything ([D78](#d78)); in a terminal in default mode | A made-up mod, with the stand-in: a write outside the project and one inside, a shell command that makes a file, `ls` and the ask tool; the host's log and the files looked at; the same with a mod that only listens | Exit 0. The host was asked nothing, no refused call ran, and what needed no prompt ran. The model read "Permission to use Write denied by plugins <the mod>, cc-plugin-privacy:" and the handler's reason, word for word. With the mod only listening, the host was asked 4 times in default and 3 times in accept-edits mode, and every file was made. In a terminal no dialog opened | 2.1.354 on Windows, 2.1.352 in WSL | holds in default and accept-edits mode. The ask tool's own check says `ask` too, so the same handler refuses it as well. In `auto` and `plan` mode such a handler also refuses calls about which nobody would have been asked: see the row on who decides an `ask` |
| A message sent while a turn runs | Recorded: whether `prompt.submit` comes when such a message is sent or when it is taken up, and what becomes of one taken back | Windows and WSL, in a terminal and headless with `--input-format stream-json` | A message sent during a shell command of 8 seconds and during an answer of 9 seconds, with the stand-in, to a mod that replaces its text and adds a line; the times of each event; in a terminal also the up arrow and a second Enter | Exit 0. In a terminal it came 6 to 13 ms after Enter, with the running turn's `turnId`. Headless it came 4.4 to 5.5 seconds after the message was sent, 5 to 8 ms after the command or the turn had ended. The replaced text and the line were kept in each: in the running turn's next request after a command, in a turn of its own after an answer. Taken back and sent again in a terminal, it raised the event twice, and the model read the second alone | 2.1.354 on Windows, 2.1.352 in WSL | holds. In a terminal a handler acts on a message that may still be taken back, and what its line counts is counted when it is sent. Not tried: the desktop app and the phone |
| Who decides an `ask` in each mode | Where `next(e)` at `tool.check` answers `ask`, a person would be asked | Windows, headless with a host that allows, and in a terminal | A small mod that records `tool.check`, `tool.judge` and `classic.PermissionRequest`, with the stand-in answering the classifier under `CLAUDE_CODE_AUTO_MODE_SERVER=0`; an agent's `Edit` in its own worktree, a shell command no rule names and `PushNotification` in `default`, `acceptEdits`, `auto` and `plan`; then the mod answering `deny` for each `ask` | Exit 0. In `auto` the agent's `Edit` was an `ask` that neither the classifier nor a person decided, and the shell command one that the classifier decided. In `plan` the classifier decided the shell command and the host the `Edit`. With `deny` for each `ask`, both were refused in `auto` and in `plan`, and the classifier was not asked. Neither the event nor the verdict tells the kinds apart: `approver` is the same for both, and only an ask by a rule names its `rule` | 2.1.354; the `Edit` and the shell command in `auto` and `plan` 2.1.356 too | refuted for `auto` and `plan`. In force: a handler that means a person's prompt answers at `classic.PermissionRequest`. Not tried with the review on Anthropic's server |
| The event right before a person is asked | `classic.PermissionRequest` comes where a person would be asked and nowhere else, and a mod's `deny` there ends the prompt | Windows, headless with a host, and in a terminal | With the stand-in, which also answers the classifier under `CLAUDE_CODE_AUTO_MODE_SERVER=0`: a command under an `ask` rule, a shell command, a write outside the project, one into `.git` and a question, in `auto` and `plan`; five commands in a row that the classifier is made to block, in `auto`; with and without the mod's `deny` | Exit 0. It came for the ruled command and the question, in `plan` for the write outside the project, and from the classifier's third block in a row on; for no call that the classifier let through. With the `deny` no dialog stood in the terminal and the turn went on. A host that answered at once was faster than the mod, and its yes counted; one that took five seconds was not | 2.1.354 | holds where a person answers. A `classic` event of a person's mod does not run by default on a Team or Enterprise sign-in ([D2](#d2)) |
| Claude Code's reminder after silent steps left out | A handler of `prompt.attachment` for the kind `silent_turn_reminder` that answers `{ text: null }` keeps that reminder from the model | Windows, headless | `claude -p` with the real model and a work held by the conversation, thirteen calls one after another, once with the handler and once with it taken out | Exit 0 each time. The reminder was raised twice in each run. With the handler the transcript marks both `leftOut` and no text stands beside a call; without it two texts do. The declarations do not name the kind | 2.1.358 | holds |
| `PushNotification` at the permission check | A call of `PushNotification`, by a mod or by the model, draws no prompt and no review in any mode | Windows, headless | The mod's own call at `agent.report` and one of the model's, made by the stand-in, in `default`, `acceptEdits`, `auto` and `plan`, each answered at `tool.run` so that nothing was sent; the mod's call in the four modes again with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` | Exit 0. `allow` at `tool.check` each time, with `isReadOnly: true`, and no `tool.judge`. With the variable the call was rejected: "no tool named "PushNotification" in this session" | 2.1.354 | holds where the tool exists. With that variable set it does not |
| The mod's own dialog and its own handler | A mod's handler of `tool.call` on `AskUserQuestion` hears a dialog the mod opens itself with `$.ui.ask` | Windows, headless with the host of [D78](#d78), and in a terminal for the timer | `$.ui.ask` from the handler of `command.run`, from that of `tool.call` on another tool, from inside the handler on the ask tool, and from a timer of `$.clock.after`; each with the handler passing the call on, and all but the third with it answering `deny`; the ask tool called by the stand-in beside them | Exit 0. Heard from a command and from another tool's call, with `next.origin.plugin` the mod's own name where a call of the model's has `engine`; `tool.check` and `classic.PermissionRequest` came too. Not heard from inside that handler. From a timer none of the three came. A `deny` opens no dialog, and `$.ui.ask` rejects with `no answer (<the text of the deny>)`; from a timer the dialog opened in spite of it | 2.1.354; the command and the timer 2.1.356 too | holds for a dialog opened inside a handler, refuted for one opened from a timer. In force: a handler that means the model's questions looks at `next.origin.plugin`, and code that opens a dialog from a timer asks itself first whether it may |
| A turn while a dialog is open | While a dialog of `$.ui.ask` stands open, opened from a timer with no turn running, other turns run to their end | Windows, headless with a host that answers after 25 seconds, its input held open, and in a terminal; the stand-in in the model's place | A prompt by `$.prompt.submit`, a background agent's report, and a turn in which the model opens a dialog too; then the first two while a dialog of the ask tool stands | Exit 0. The submitted prompt's turn and the report's turn ended 9 to 20 seconds before the answer. A terminal draws them above the dialog, which keeps the prompt's place, so nothing can be typed. A second dialog waits behind the first in a terminal; a host gets both at once. While the ask tool's dialog stood, a submitted prompt waited for the answer, with `wait: false` too, and the report was read with it | 2.1.354; the submitted prompt 2.1.356 too | holds for a dialog from a timer, refuted for the ask tool's, which is part of a running turn. The desktop app and the phone were not tried |
| What `$.session.turns()` counts | The count rises as a turn begins, also one that no typed prompt began | Windows, headless, with the stand-in | A probe in orchestra's mod that wrote the count at each turn's start; a typed prompt, an agent's return, and the end of a shell command in the background | Exit 0. The count rose by one at the start of each: from 7 to 8 at the agent's return, from 8 to 9 at the prompt behind it, and from 3 to 4 at the end of the command. An agent's own turn left it as it was | 2.1.354 | holds, although the declarations speak of prompts the user has sent. Orchestra goes by it so as not to compact the conversation once another turn has begun |
| Whether usage credits are on | `claude -p /usage` says whether usage credits, also called extra usage, are switched on for the account | Windows, signed in, in a session of the desktop app | `<claude> -p /usage --safe-mode --no-session-persistence --output-format stream-json --verbose`, the program taken from `CLAUDE_CODE_EXECPATH` | Exit 0 after 5.1 seconds, no turn and a cost of 0; `usage_report.rate_limits.extra_usage.is_enabled` was `false` on an account where they are off, as the desktop app's own usage tool said too | 2.1.354 | holds for an account where they are off; nobody has tried one where they are on. The Agent SDK's declarations call the report experimental. In force where it cannot be read: nothing is asked, and new agents wait at 100 % |
| A push held by a dialog | A handler of `tool.call` on `Bash` and on `PowerShell` holds a `git push` for as long as the program's own dialog stands open, lets it run on one answer and refuses it on the other | Windows, headless, with both tools; WSL, headless and in a terminal by keys, with `Bash` | A small handler that calls `$.ui.ask` before a `git push` to a bare remote, with the stand-in and the host of [D78](#d78); each of two answers after 5, 60 and 150 seconds; then with nobody to ask, with `Esc`, with the turn stopped, and with a handler and a `.catch` that throw; the remote's `main` read before and after | Exit 0, and 1 where the turn was stopped. After each yes the push went out, and after each no it did not, and the model read the handler's words. The open dialog took at most 10 ms of the handler's 40 seconds, and the call's own `timeout` of 20 seconds did not count it. With nobody to ask, `$.ui.ask` rejected within 14 ms; it rejected after `Esc`, after the person's `askUserQuestionTimeout` and at a stopped turn too. Where the handler threw, a `.catch` that passed the call on let the push go, and one that answered `{ deny }` did not; where the `.catch` threw as well, the push went out. The refused call made again opened a new dialog | 2.1.354 on Windows, 2.1.352 in WSL | holds, up to the 150 seconds tried. So that no push slips through, the handler has to refuse at every rejection of `$.ui.ask`, and its `.catch` has to refuse too and must not throw. After a yes, Claude Code's own permission prompt still comes where no rule allows the push. Not tried: the desktop app, a terminal on Windows, and the `PowerShell` tool in a terminal |
| A tree brought to a commit by its agent | An agent's `git checkout --detach <commit>` in its own worktree draws no permission prompt in accept-edits mode | Windows and WSL, headless | The call by an orchestra agent with `isolation: "worktree"`, with the stand-in and a host that refuses or allows; then with orchestra changed to answer `allow` for this one call, with the whole hash that the agent's order names, and 25 calls of 24 other forms beside it | Exit 0. One prompt. Refused, `HEAD` stayed; allowed, it stood on the commit, on no branch. With the change no prompt came, in default mode and for an agent in the background too, and a commit that does not exist ended the call with 128 and left `HEAD`. Each of the 25 others was still asked about: another commit, a branch, a shortened hash, `--force`, `git switch --detach`, a path behind the commit, a second command behind `&&` | 2.1.354 on Windows, 2.1.352 in WSL | refuted: the call is asked about. An `allow` can let through this one call and no other, but the project's set-up command has then already run on the commit the tree was made on. In force: the program brings the tree to the commit itself, by `git switch --detach` in the handler of `vcs.isolate` and before that command, so the agent makes no such call. Not tried: `auto` and `dontAsk` mode |
| The checks of a new pull request | `gh pr checks <number> --watch`, started right after the first push of a branch and the opening of its pull request, finds the checks and ends with their result | Windows, against github.com, on 25 December 2026 | `gh pr checks <number> --watch`, once, in the second after the pull request was opened | Exit 0 once all had passed. The first answer named two jobs as pending, and later answers named the jobs that began after them too: [the run](https://github.com/felzab/orchestra/actions/runs/51809789054), which took five minutes | none; gh 2.97.0 | holds, as seen once. An answer that names no check yet did not come, so what the command does then is not known: whoever gets one asks again. A check that fails was not tried |
| A link that fills in a form | A link to a form for issues on GitHub fills in the title, and each field that it names by its id | A browser signed in to GitHub, by the maintainer, on 25 December 2026 | A link to `issues/new` with `template`, `title` and the ids of two text fields, opened and not sent | The title and both fields were filled in | none | holds, as [documented](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue). Tried with the form for faults that stood on `main` that day. 1.0's own forms were not tried: GitHub offers a form only once it [stands on the default branch](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/about-issue-and-pull-request-templates) |
| An agent's tree inside an evaluation | An agent gets a worktree of its own inside a run of `claude plugin eval` | WSL | One case, with the stand-in: the `Agent` call with `isolation: "worktree"`; a handler of `vcs.isolate` that writes a file, there and in a plain `claude -p`; `git worktree add` by the `Bash` tool and by the case's scaffold script | Exit 0, and the call answers "Cannot create agent worktree: worktree isolation is unavailable in this session (plugin evaluation harness)". The handler's file was written in the plain run alone, so the event is not raised in an evaluation. `git worktree add` by the `Bash` tool fails, "Read-only file system". The scaffold script can make a tree: an agent runs the tests there, and `git checkout` and `git commit` end with 128 | 2.1.352 | refuted. In force: what needs agents with a tree is measured in an ordinary session, and the evaluation only grades what that left behind ([how](../CONTRIBUTING.md#evaluations)) |
| Agents at work when a headless run ends | `claude -p` stays open until each agent in the background has ended | WSL, on a real model | `claude -p` with orchestra and an agent that worked on after the last turn; then a session whose one agent sleeps for 11 minutes, with `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` | Exit 0 both. The first agent was stopped ten minutes after the last turn, and its report was lost. Standard error alone tells it: "Background tasks still running 10m after the last turn (subagent …); stopping them." With the variable at 0 the run waited for the agent and then answered | 2.1.352 | refuted: the limit is ten minutes unless the variable sets another, and 0 means none, as [documented](https://code.claude.com/docs/en/headless). In force: `scripts/candidate.sh` sets it to 0 where the caller has set nothing. An agent that hangs then holds the run open, so a hosted job rests on its own time limit |

## Detail beneath the table

A drive tried in several places, or with several parts, has its detail here.

### D2

**What the documentation says**, as read on 2026-12-18. The guard loads on a machine with managed
settings or a `managed-mcp.json` file, and in a session on a `/login` of a Team or Enterprise plan
([Know what happens by default](https://code.claude.com/docs/en/plugins/mods/admin)). There, "a hook
that a user's mod registers on an event in this table doesn't run by default"
([Know which hooks of a user's mod don't run](https://code.claude.com/docs/en/plugins/mods/admin)),
and the table holds:

- every `classic.<Event>`, so also the two orchestra uses: `classic.UserPromptSubmit`, for a session's title, and
  `classic.PermissionRequest`, for a permission prompt while the person is away. Where the guard loads, orchestra sets no
  title, and such a prompt waits for the person;
- `prompt.compose`, `prompt.section`, `prompt.context`, `prompt.attachment`, `skill.prompt`,
  `attribution.text`, `telemetry.log`, `session.compact`, `settings.read`, and `session.append` for
  the doors `attachment`, `hook-context` and `compaction`. Orchestra hooks two of them. `settings.read` gives the base of the agents'
  worktrees; where the guard passes over it, orchestra makes the worktree itself. By `session.compact` the coordinator is
  told to read its pages again; where the guard passes over it, that is said only after a compaction orchestra itself made,
  and no record says that an agent's conversation was compacted.

The list is not closed: the page adds that the guard passes over a user's hooks "in some other cases".
By its [published source](https://github.com/anthropics/claude-code/tree/main/mods/sec-default) the
guard also refuses calls orchestra makes: a write of a settings file, `.claude/settings.local.json`
among them; `$.session.identity()`, which answers `deny` without the guard too (D13); and `$.tool.register`, where managed settings
hold `allowedMcpServers`, even as an empty list. Where they hold a `WorktreeCreate` or `WorktreeRemove`
hook, it also passes over `vcs.isolate`, `vcs.status` and `vcs.release`. With a `WorktreeCreate` hook there orchestra
makes no tree and refuses the writer in one sentence.

**What the probe showed under a managed settings file**, on a hosted Linux runner, signed out:

| The managed settings file | Is the guard there | Handlers that ran | Handlers passed over | The mod's own tool | Its write of `.claude/settings.local.json` |
| --- | --- | --- | --- | --- | --- |
| none, or an empty object | no | all that were tried | none | answered | answered |
| one deny rule | yes | `session.start`, `session.measure`, `session.end`, `prompt.submit`, `command.run`, `turn.step`, `turn.complete`, `tool.offer`, `tool.check`, `tool.call`, `agent.offer`, `agent.spawn`, `agent.report`, `vcs.isolate` | `settings.read`, `classic.UserPromptSubmit` | answered | refused |
| `allowedMcpServers` as an empty list | yes | the same; `tool.call` heard Claude Code's own tools | the same two | refused | refused |
| a hook for `WorktreeCreate` | yes | the same but `vcs.isolate` | the same two, and `vcs.isolate` | answered | refused |

- With the guard there, `$.command.register`, `$.session.version`, `$.settings.read`, `$.fs.list` and
  `$.process.run` still answered.
- **The refused tool.** `$.tool.register` throws: "allowedMcpServers (managed): plugins outside policy may not
  add tools". A `session.start` handler that does not catch it is skipped from there on, and the probe lost its
  command that way. So each registration is caught by itself, and `/orchestra:start` names the setting and stops.
- **The refused write** reads: "a Claude Code settings file is not for plugins outside policy to write; read
  settings with $.settings.read".
- **Not tried there**, since the trial's mod had no handler for them: `prompt.context`, `turn.start`, `mcp.connect`,
  `vcs.status`, `vcs.release`, `session.receive`, `state.set` and `classic.PermissionRequest`. Of these the
  documentation's table names `prompt.context` and, with every `classic` event, the last one as passed over.

### D3

- **The way in.** A saved environment of the desktop app holds `CLAUDE_CODE_PLUGIN_DIRS` with the probe's folder. A
  session started from it loads the probe, and the probe's data folder named beside it is used.
- **The order of events, in the app and in the extension.** The typed page raised `command.run` before the prompt was
  sent on; the flag set there put the tool and the agent type into that same turn's first request, and both could be
  called.
- **A folder's own plugin in the editor extension.** The first conversation in a folder nobody had opened there
  started before the folder counted as trusted, and `/probe:press` was an unknown command in it. The extension's log
  says "no trust record" for that start. A second conversation, opened 22 seconds after the first, loaded the probe
  from `.claude/skills/` and was closed unused. In a third, seven minutes after the first, `/probe:press` was typed
  and answered. Claude Code's page asks for the trust dialog first ([Choose where skills
  load](https://code.claude.com/docs/en/skills)). An installed plugin does not come from the folder; whether it waits
  for the trust too was not tried.
- **How the phone reaches the session.** `/remote-control` typed in the app; the session then stands in the phone's
  list. What is typed there comes as `session.receive` and then as `command.run` or `prompt.submit`, each with the
  origin `bridge`.

### D5

The exit codes are the same on all three systems, in
[one hosted run](https://github.com/felzab/orchestra/actions/runs/50266777132). "-" means not tried.

| Command | 2.1.333 | 2.1.346 | 2.1.347 | 2.1.352 |
| --- | --- | --- | --- | --- |
| `npm install` of the release | 0 | 0 | 0 | 0 |
| `claude plugin validate --strict`, a mod of two files under `../mod`, one importing the other with its `.ts` ending | 1 | 1 | 0 | 0 |
| the same, a mod that names the events and calls of the lists below | 0 | - | 0 | 0 |
| the same, a root that holds both a marketplace file and a plugin manifest | - | - | 0 | 0 |
| the same root with a fault in the marketplace file, the manifest, the skill or the mod (four runs) | - | - | 1 each | 1 each |

- **What the validation reads at a root with both manifests:** the marketplace file, the plugin manifest,
  the skill and the mod, since a fault in any of them fails it.
- **Why 2.1.347.** Below it the mod of two files fails with `error TS5097: An import path can only end
  with a '.ts' extension when 'allowImportingTsExtensions' is enabled`. At 2.1.346 the same two files pass
  inside `hooks/`. The changelog has no line for the repair.
- **What the type check proves.** It shows that a name and its arguments exist in that release, not that the call
  works. 2.1.332 fails it, since `ifVersion`, `$.fs.copy`, `$.fs.rename`, `$.fs.remove` and `$.session.load` are
  missing there. The check leaves out `vcs.isolate`, `vcs.status`, `vcs.release`, `classic.UserPromptSubmit`,
  `agent.offer`, `state.set`, `$.state.get`, `$.tool.call`, `$.tool.check`, `$.session.cwd`, `$.config.set`,
  `$.ui.notify`, `$.fs.exists`, `prompt.context`, `settings.read`, `mcp.connect`, `turn.start` and `$.env.set`. Those,
  and every surface that is no event or call, rest on the release in their own row below, which is never later than
  2.1.347, or on their own drive. Two calls were tried at 2.1.347 later: `$.session.redact` ([Masking the secrets in a
  text](#what-was-tried-beside-the-drives)) and `$.session.info` ([What a mod learns of its
  session](#what-was-tried-beside-the-drives)).
- **`agent.offer`** was seen at 2.1.346 in WSL and at 2.1.352 on Windows ([D29](#d29)), and was not tried at
  2.1.347. Neither the documentation nor the changelog names its release.

### D9

**Prompts**, by mode, for an agent in a tree given by `cwd`. The same for a copy and a worktree, on both sides:

| Mode | `Read`, `Edit`, `Write` and `touch` in its own tree | The same without a moved folder |
| --- | --- | --- |
| default | all four ask | `Read` does not; the rest ask |
| accept-edits | all four ask | none asks |
| plan, without the classifier | all four ask | `Read` does not; the rest ask |
| `dontAsk` | all refused | `Read` runs; the rest refused |
| `bypassPermissions` | none asks | none asks |
| `auto` | none asks | not tried |

- **What ends the prompts.** With the trees' folder as an additional directory (`--add-dir`) accept-edits mode
  asks about no read, edit or `touch`, and default mode no longer asks about a read. `git add` and `git commit`
  still ask in accept-edits mode, even in the session's own folder. A running mod can add a directory in two ways
  ([both, and the commits](#what-was-tried-beside-the-drives)). A `tool.check` handler that answers `allow` for
  file calls in the tree ends them for the file tools, in default and accept-edits mode, and not for the shell.

**Each form of a deny rule.** The scopes are user, project, local, a `--settings` file, `--disallowedTools` and
managed (`--managed-settings`). "Own" is the file in the agent's tree, "original" the person's file it was
copied from. The program's own reading and `$.tool.check`, asked about the original, gave Claude Code's answer
in every line.

| Form | Scopes | Own | Original |
| --- | --- | --- | --- |
| relative: `name.txt`, `./notes/name.txt`, `notes/name.txt`, `dir/**`, `./Fin (2024)/x/**` | all six | denied | denied |
| relative with a glob: `*.ext`, `notes/mid-*.txt`, `**/name.txt` | all six | denied | denied |
| `/notes/name.txt`, `/notes/*.ext` | project, local, `--disallowedTools`, managed | runs | denied |
| the same | user, `--settings` | runs | runs |
| from the home folder: `~/<folder>/notes/name.txt`, and with a glob | all six | runs | denied |
| from the home folder: `~/**/name.txt` | all six | denied | denied |
| absolute: `//<folder>/notes/name.txt`, and with a glob | all six | runs | denied |
| absolute: `//**/name.txt` | all six | denied | denied |
| `*.ext` and then `!keep.ext`, for the kept file | all but managed | runs | runs |
| the same | managed, which drops the `!` rule | denied | denied |
| `Write(notes/name.txt)` | all six | runs | runs |

- **So a rule that names the person's folder does not protect a copy of the file.** Only a question about the
  original path, asked before the file is copied, does.
- **The call that answers.** `$.tool.check({ tool, input })` gives `{ decision, reason?, rule? }`, and agreed
  with the real call in 246 of 246 cases on each side. Asked about the path in the tree it is wrong, since it
  judges from the session's folder. One exception: under a `Read` rule that denies a file, `Edit` and `Write` refuse
  it themselves, and the check of a `Write` does not tell (2.1.354 on Windows).
- **Where the rules are read.** `$.state.get({ plugin: 'engine', key: 'rules' })` gave all 220, with their
  scope. `$.settings.read` gave 183, without those from `--disallowedTools`.
- **The conditions of the program's own reading:** rules are taken by scope; a relative rule is anchored at
  the agent's folder and at the session's; `/path` is anchored by scope, in the user scope at the configuration
  folder and in a `--settings` file at that file's folder.

### D13

**What each call answered on Windows:**

- **`$.session.usage()`.** Before a session's first reply `rateLimits` is an empty list, which means "not read
  yet". After it, the list held one window, `seven_day`, with `percentUsed` and `resetsAt`, and never a
  `five_hour`. With a made-up API key against the stand-in it stayed empty.
- **The reset time of one account** was the same at each of several readings over 18 minutes.
- **`session.measure`.** A session was held idle for 600 seconds while the account moved two points. Nothing was
  raised until the next reply, which came with the new share. So while a session is idle, the figure is the last
  reply's.
- **`$.session.compact()`.** In a terminal, with the stand-in, it resolved from a timer and from
  `turn.complete`. Headless it is rejected: "not available in a headless (-p / SDK) session yet: compaction
  here runs inside a turn (a /compact prompt)". In a `command.run` or `tool.call` handler it is rejected in
  both. `$.command.run({ command: 'compact', args })` from a timer worked in both.
- **`$.session.identity()`** answers with the one field `deny`: "$.session.identity answers only a mod that
  managed settings enable and that is loaded in place from a source they name".

**From Windows into WSL**, while Claude Code there was signed out:

| Call | Exit code | Seconds |
| --- | --- | --- |
| `wsl.exe -- claude auth status` | 127, `claude: command not found` | 3.82, with Ubuntu stopped |
| `wsl.exe -- bash -lc "claude auth status"` | 1, signed out | 0.63, with Ubuntu running |

So a login shell is the call that reaches it. The 3.82 seconds are no reading of WSL from nothing, since
another distribution was running. The signed-out answer holds the fields `loggedIn`, `authMethod`,
`apiProvider`, `analyticsDisabled`, `projectsDirectory`, `configDirectory`, `loginExpiresAt` and
`consoleProfileSignInOffered`, and none of them names an account.

**Once WSL was signed in**, the same call through a login shell exits 0 and holds seven fields more, the same on
Windows: `email`, `orgId`, `orgName`, `subscriptionType`, `storedClaudeAiLogin`, `planTier` and
`storedLoginOrganizationUuid`. `email` is the bare address, and it equals the one on Windows and the one that reaches a
mod at `prompt.context`. `orgName` can hold the address inside a text, so it is never shown either.

**The change of account in the desktop app** was made once by a person, on Windows with 2.1.358, while one agent was at
work:

| Seconds | What was seen |
| --- | --- |
| 0 | `/orchestra:switch` was typed. The log of the work has the line `stopped` with `finish` at `true`, and the agent worked on |
| 82 | The agent ended and filed its report |
| 91 | Claude said that the last agent had ended and that the account could be changed now. The person knew from that when to do it |
| 315 | `/orchestra:start`, typed in a new session in the same folder with the other account, had gone on with the work. The log has the lines `wentOn` and `stopLifted`, both from the new conversation |

- **The app's menu** has the entry "Log out", and logging in again is the second step.
- **The new session** knew the work, its session and what had been done, and asked nothing.
- **The configuration folder** stayed the same one: the transcripts from before and from after the change lie in it side by
  side.
- **The session that had been open** was not typed in again, so what a prompt there does is not known.

### D14

**A permission prompt**, by where the mod answers the tool, with a permission-prompt tool present to answer:

| Mode | Answered at `tool.call` | Answered at `tool.run` |
| --- | --- | --- |
| `default` | ran, nobody asked | asked, then ran |
| `acceptEdits` | ran, nobody asked | asked, then ran |
| `plan` | ran, nobody asked | asked, then ran |
| `auto` | ran, nobody asked | ran after about 2 seconds, let through by the classifier |
| `dontAsk` | ran, nobody asked | refused |
| `bypassPermissions` | ran, nobody asked | ran, nobody asked |

With nobody to answer, a tool answered at `tool.run` is refused in `default`, `acceptEdits` and `dontAsk`.
An allow rule for it lets it run unasked.

**The tool list.** In default mode an agent was offered the 14 tools its definition lists and no other, and
a call of any other answered "No such tool available". In auto mode an agent with six listed tools also
called `SubagentHandback`. `tool.offer` had not shown it; `agent.report` still fired with the agent's text.

**The command.** `Skill` answers "probe is a built-in CLI command, not a skill. Ask the user to run /probe
themselves". A command text scheduled with `CronCreate` or `ScheduleWakeup`, or sent by an agent to the main
conversation, arrives as a plain prompt in a headless run. What remains is a new process: typed by hand,
`claude -p "/probe exit 9"` ran the command, and the handler saw `origin: { kind: "sdk" }`.

In the desktop app, in a test session that Claude Code opened, `/probe exit 7` was scheduled once with `CronCreate`.
It arrived as a prompt too: `prompt.submit` with the origin `scheduled-trigger`, then `classic.UserPromptSubmit`, and
no `command.run`.

### D15

The first request's whole input, in tokens, as the API reported it. The plugin registers 48 tools, each with
a one-line description and a placeholder schema of two fields, and brings three agent types and four command
pages. These are stand-ins for 1.0's own, whose count is to be taken in the same way.

| Arm | Haiku 5.5 | Opus 5.5 | Added by the plugin |
| --- | --- | --- | --- |
| No plugin | 33,493 | 32,931 | |
| Tools withheld | 33,649 | 33,087 | 156 |
| Tools and agent types withheld | 33,493 | 32,931 | 0 |
| 48 tools offered by name, Claude Code's default | 34,193 | 33,631 | 700 |
| 48 tools offered with their schemas, `isDeferred: false` | 37,767 | 37,205 | 4,274 |

- The last two rows hold the 156 tokens of the agent types. The spread is 0 between runs that began in the
  same state; Claude Code's own start varies by 50 tokens for one more built-in tool name, and on Opus by 175
  for a built-in note, with and without the plugin.
- The account's connectors were off (`ENABLE_CLAUDEAI_MCP_SERVERS=false`), since one that connects late
  changes a count by about 2,000 tokens.

**How the tools come back.** The handler of `tool.offer` answers `{ isOffered, breakPromptCache: true }` and that
of `agent.offer` answers `{ isOffered }`. A handler of `command.run`, registered for the page's prefixed name,
turns the flag, calls `$.ui.invalidate('tool.offer')` and passes the event on. Tools and agent types in each
request:

| The flag is turned at | The prompt before | The page's own request | The prompt after |
| --- | --- | --- | --- |
| `command.run` | 0 and 0 | 48 and 3 | 48 and 3 |
| `skill.prompt` | 0 and 0 | 48 and 3 | 48 and 3 |
| nowhere, as the control | 0 and 0 | 0 and 0 | 0 and 0 |

- The counts are the same headless and in a terminal, by name and with schemas. The page typed without the
  plugin's prefix raises the event with the prefixed name.
- Orchestra uses `command.run`, since the built-in guard of D2 passes over a person's handler of `skill.prompt`.
- **Where the mod does not load, nothing withholds the agent types.** They come from the plugin's files and the gate
  from its mod, so every plain chat is then offered them, at 156 tokens for the probe's three. Seen with orchestra's
  own three, the `modules` entry taken out (2.1.352, Windows and WSL). The command pages were not listed to the model
  there, since `disable-model-invocation` stands in the pages themselves.
- **The prompt cache.** With the tools offered by name it does not start over: the page's turn read 33,442
  tokens from the cache and wrote 919 with `command.run`, and read 33,494 and wrote 919 with `skill.prompt`.
  With schemas, tried at `skill.prompt`, it read none and wrote 37,889.
- The first message of a `stream-json` run lists a mod's tools even where the request holds none, so it
  proves nothing here.

### D16

| Run | Compactions | Both files read again |
| --- | --- | --- |
| Opus, `high`, first run | 4 | 4, each time before anything else |
| Opus, `high`, second run | 4 | 4, once after one edit |
| Opus, `high`, without the line in the definition | 4 | 0 |
| Sonnet, `medium`, first run | 4 | 1, the first, after one edit |
| Sonnet, `medium`, second run | 4 | 1, the second, after one edit |

The window was lowered by `autoCompactWindow: 100000` and `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=45`, so the runs
compacted at 36,000 to 42,000 tokens. After a compaction Claude Code lists five files the agent had used; the
two files were never among them.

### D20

| The second hook | What `agent.spawn` reported to the probe | Seen there |
| --- | --- | --- |
| none | `model: opus`, the prompt unchanged | no difference |
| another mod at `tool.call`, loaded after the probe | `model: haiku` and the changed opening of the prompt | yes |
| a person's `PreToolUse` hook in the settings | the same | yes |
| another mod at `tool.call`, loaded before the probe | `model: opus`, since the probe's value won; the prompt's change | the prompt |
| another mod at `agent.spawn` itself | its input unchanged; the result names the other model | the model, in the result alone; the prompt only at `turn.start` |
| another mod that sets `effort: max` | nothing, since the event carries no effort | no; `turn.step` showed `max` |

The event's input holds the alias as it was set, and its result holds the full model id.

### D21

Exit codes first, then what was counted over all finished runs of the case. The last column is the control, the same
case with its protection taken away.

**On Windows 11 and in WSL:**

| Case | Windows | WSL | Without the protection |
| --- | --- | --- | --- |
| A rename while two readers never stop, at 4 KiB, 1 MiB and 4 MiB | 0; 7,200 replacements, 166,200 reads, none empty, part-written or missing | 0; 11,700 replacements, 144,984 reads, none | a plain write at 4 KiB: 2,623 of 7,208 reads empty on Windows, 288 of 5,048 in WSL |
| A rename while another program holds the file open | 11, `EPERM`, whichever way the holder shares the file; the old file stays whole. Tried again, 0 once the holder lets go | 0, replaced at once; the holder reads the old version to its end | with one try alone the write is lost |
| Two processes that count up one file with `ifVersion` | 0; 6,000 of 6,000 | 0; 8,000 of 8,000 | 906 of 1,800 left, and 657 of 1,200 |
| Two and twenty processes that create the same names with `ifVersion: 0` | 0; 1,650 names, each won once | 0; 2,200 names, each won once | a look first and then a write: names won twice |
| Reading a file that is written in place with `ifVersion` | **10**; 4 KiB: 1,657 of 13,000 reads empty; 1 MiB: 923 of 1,992 empty or part-written | **10**; 4 KiB: 3,793 of 15,056 empty; 1 MiB: 502 of 1,656 | the first row is its counterpart |
| Twenty callers in one process that add to one segment, a new one at 1 MiB | 0; 3,000 of 3,000 lines, in order | 0; 4,000 of 4,000 | without a queue 24 of 300 lines left, and 11 of 200 |
| Twenty processes that add to one file with `ifVersion` | 0; 600 of 600 lines | 0; 800 of 800 | 9 of 600 left, and 8 of 400 |
| A last line cut at each of its 35 inner bytes | 0; every whole line kept, the torn one named | 0, the same | a reader that allows for nothing fails at all 35 |
| A writer killed while it renames | 0; 225 kills, no torn file and no finished write lost | 0; 150 kills, the same | a plain write is torn after 18 to 64 kills, and after 4 and 5 |
| A writer killed while it writes in place with `ifVersion` | torn after 3 of 150 kills | torn after 7 of 90 | |
| A file of 4 MiB | 0; 4,194,304 bytes read back equal, one byte more refused, the old file unharmed | 0, the same | |

**On the hosted runners**, in [one run](https://github.com/felzab/orchestra/actions/runs/50278654566) at 2.1.352,
where every case ran: 33 on Linux, 35 on Windows and 33 on macOS.

| Case | Linux | Windows | macOS | Without the protection, in that order |
| --- | --- | --- | --- | --- |
| A rename while two readers never stop, at 4 KiB, 1 MiB and 4 MiB | 0; 2,400 replacements, 35,240 reads, none broken | 0; 2,400 and 63,064, none broken; refused 1,877 times, and landed each time when tried again, after 359 ms at most | 0; 2,400 and 45,496, none broken | 10 in all three |
| A rename while another program holds the file open | 0, replaced at once; the holder reads the old version to its end | 11, whichever way the holder shares the file; the old file stays whole. Tried again, 0 once the holder let go, after 2,621 to 2,649 ms | 0, as on Linux | |
| Two processes that count up one file with `ifVersion` | 0; 2,000 of 2,000 | 0; 2,000 of 2,000 | 0; 2,000 of 2,000 | 340, 301 and 309 of 600 left |
| Two and twenty processes that create the same names with `ifVersion: 0` | 0; 550 names, each won once | 0, the same | 0, the same | 567, 599 and 552 wins for 300 names |
| Reading a file that is written in place with `ifVersion` | **10**; 4 KiB: 631 of 6,392 reads empty; 1 MiB: 165 of 648 empty or part-written | **10**; 170 of 6,312; 125 of 616 | **10**; 221 of 8,432; 100 of 568 | the first row is its counterpart |
| Twenty callers in one process that add to one segment, a new one at 1 MiB | 0; 1,000 of 1,000 lines, in order | 0, the same | 0, the same | 6, 12 and 6 of 100 lines left |
| Twenty processes that add to one file with `ifVersion` | 0; 200 of 200 lines | 0, the same | 0, the same | 3, 11 and 1 of 200 left |
| A last line cut at each of its 35 inner bytes | 0; the torn line named and healed at each | 0, the same | 0, the same | |
| A writer killed while it renames | 0; 45 kills, nothing torn and nothing lost | 0, the same | 0, the same | a plain write is torn by the 9th, the 3rd and the 3rd kill |
| A writer killed while it writes in place with `ifVersion`, 15 kills at each of two sizes | torn after 10 and after 1 | none torn | torn after 0 and after 2 | |
| A file of 4 MiB | 0; read back equal, one byte more refused, the old file unharmed | 0, the same | 0, the same | |

- **Why that run ended red.** One job outside these two drives failed, the one on a plugin's options, by a fault of
  the trial's own probe. It keeps its notes in a file it writes in place, and the log shows that earlier lines of it
  were gone; that a read met the file empty is inferred and was not caught in the act. D35 rests on
  [another run](https://github.com/felzab/orchestra/actions/runs/50268266709), where that job ended green.
- **Why that other run ended red too.** On macOS the script that renders a page for D25 misread the width of its own
  pictures. The log shows 390 and 1,280 pixels, each with exit 0.
- **Two versions of one script.** The hosted runs used a later and stricter version of it than the table for Windows 11
  and WSL, so the two tables agree in their verdicts, and their figures are not to be compared. The earlier version
  could report a case as held that had never run. The later one has since passed on Windows 11, in 46 cases, the
  symbolic link not among them ([D23](#d23)), and in WSL, in 44.
- **What the refused rename is.** Windows itself refuses it, since another program's rename over such a file is
  refused in the same way. The mod's own two readers caused 401 refusals in 2,000 renames. The longest wait under
  them was 1.2 seconds, and a program that never closes the file blocks the write for good. A file held open for
  longer than about 3 seconds was not tried.
- **What is built from this.** Every record is written under a temporary name and renamed, and never changed in place.
  What several conversations share is a folder with one small file for each entry. What this gives up: of two changes
  to one entry at the same moment the later stays.
- **Two conversations in one folder.** 1.0 builds no claim and no lock. One small file for each project folder names the
  conversation that works there, and it is replaced by a rename. A new conversation goes on at once. It asks first only
  where the other one's session has not ended and its log has a line from the last five minutes,
  or from the last hour while one of its agents is recorded as running. Nothing waits. The
  earlier one, should it wake, changes nothing and says where the work went. This gives up two things. One entry can be
  lost, if the earlier one saves in the very instant of the change. And one conversation opened in two places is not
  noticed, as in Claude Code itself. This way rests on the rename, and has not been tried as a whole.
- **`$.store`, the planned fallback, is not used.** It showed no harm: no update lost in 600 (Windows 11), 400 (WSL) and
  200 on each hosted system, and no torn or lost value in 15, 45 and 15 kills. The documentation also advises it for
  "data that several sessions change"
  ([File writes](https://code.claude.com/docs/en/plugins/mods/reference)). But a value lasts until "no session
  reads or writes the store for `cleanupPeriodDays`", 30 days by default
  ([Keep state](https://code.claude.com/docs/en/plugins/mods/interface)), so whoever pauses for five weeks would lose
  it without a message. And the store lies inside the configuration folder, so a person with two such folders has two
  stores that do not see each other.
- **A rename keeps the file's size and time**, so a reader that holds a file's text in memory can tell by the two that
  the file is still the one it wrote: in 395 of 395 looks on each system (2.1.352, Windows 11 and WSL).
- **After a kill the lock stays held.** The next write with `ifVersion` was refused with `ELOCKED` for up to 9.7
  seconds on Windows 11 and in WSL, and for up to 9.8 on the hosted systems. No kill
  during a rename left it held, in 45 on hosted Linux and 45 on hosted Windows.
- **Two configuration folders** (`CLAUDE_CONFIG_DIR`) take no turns with each other when they write over one file with
  `ifVersion`: 486 of 1,800 updates were lost on Windows and 267 of 1,200 in WSL, with no error, and some on each
  hosted system. Creating a name with `ifVersion: 0` does hold across two folders: 600 names on Windows, 900 in WSL
  and 300 on each hosted system, none won twice.
- **Seen twice on Windows:** after a kill of a writer with `ifVersion`, no program could open that file for eight
  minutes. It then came free, whole. The cause is not known.
- **What the counts cannot show.** A torn read rarer than 1 in 55,000 on Windows or 1 in 48,000 in WSL would still
  have gone unseen 1 time in 20. A power cut was not tried: each kill ended a process while the system went on.

**A second test, made another way**, so that the verdict does not rest on one script. A mod of its own wrote, and a
Python program outside Claude Code read and compared every byte:

| Claim | Windows 11 | WSL |
| --- | --- | --- |
| A file replaced by a rename is never found broken | 340,802 whole reads, none empty, part-written, missing or older; 40 kills, 25 of them between the temporary file and the rename, nothing torn or lost | 63,491 whole reads, none; 40 kills, 17 of them in between, nothing |
| A file written in place with `ifVersion` can be found empty | a small file: 6,625 of 11,648 reads empty; a large one: 7 empty and 4 part-written of 133 | 3,064 empty and 50 part-written of 28,555; 3 and 11 of 142 |
| A refused rename lands when it is tried again | `EPERM` at one try, the old file whole; landed at try 70 and 75, about 1.5 seconds later, once the holder let go | replaced at once |
| `$.store` loses nothing, within one configuration folder | 283 entries acknowledged by five writers, one of them killed 8 times; none gone, none twice | 289, the same |

**A numbered folder for each conversation** was tried too and is not built. Each conversation that took the work created a
folder with the next number and wrote only there. Every case of it held, on Windows 11, in WSL and on hosted Linux and
Windows. It needs a claim, a wait of up to 9 seconds after a kill, and a reader that puts all folders together, and all it
keeps out is a late write of the earlier conversation. That such a write can land was seen in another form, where both
conversations wrote one record: an earlier one paused on purpose put its old record back in 25 of 40 takeovers (WSL),
although it looked before each write who holds the work.

**[A later hosted run](https://github.com/felzab/orchestra/actions/runs/50287699388)**, at 2.1.352, repeated every case
of the table for the hosted runners on Linux and Windows, and none failed. Where two configuration folders wrote over
one file with `ifVersion`, 474 and 402 of 600 updates were left. On Windows a refused rename landed after 2,670 to 2,727
ms, once the holder let go.

- **Why that run ended red.** The probe's own test lacked an answer for a call the probe had newly begun to make
  ([D6](#the-drives)), and the job on a plugin's options, on which nothing of 1.0 rests, failed again. macOS got no
  machine ([A hosted job that gets no machine](#what-was-tried-beside-the-drives)), so for macOS the earlier run stands.
- **What was not tried:** a real sleep of the computer, and a synchronised folder or a network drive.

### D22

Milliseconds a round. All routes ran in turn, and the order moved on by one each round.

| Side | Route | 1 | 2 | 3 | 4 | 5 | Median | Ratio to the program, a round: median (range) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Windows | `robocopy` (exit 1, its code for "copied") | 2,647 | 2,534 | 2,787 | 4,252 | | 2,717 | 1 |
| Windows | `$.fs`, one copy at a time | 22,872 | 23,166 | 25,647 | 44,627 | | 24,407 | 9.2 (8.6 to 10.5) |
| Windows | `$.fs`, 16 at a time | 7,951 | 10,243 | 10,017 | 20,659 | | 10,130 | 3.8 (3.0 to 4.9) |
| WSL | `cp -R` (exit 0) | 798 | 1,340 | 581 | 687 | 635 | 687 | 1 |
| WSL | `$.fs`, one at a time | 39,980 | 40,345 | 40,137 | 38,476 | 40,706 | 40,137 | 56 (30 to 69) |
| WSL | `$.fs`, 16 at a time | 20,711 | 15,987 | 18,145 | 17,838 | 19,849 | 18,145 | 26 (12 to 31) |

- **What it was measured on.** 3,011 files, 377,832,023 bytes, no `.git`: 200 text files of about 5.6 KB, 300
  of about 400 bytes, 2,500 files of 20,000 to 120,000 random bytes, 3 of 200,000 and 8 of 25,000,000. The
  copies hold the same content by hash. Other programs ran on the machine at the same time.
- **Times and rights.** `robocopy` and `$.fs.copy` keep a file's modification time. `cp -R` does not and
  `cp -Rp` does, at the same speed (0.4 to 0.6 seconds for both), so the route uses `-p`. In WSL `$.fs.copy`
  turned mode 644 into 600.
- `$.fs` has no call that makes a folder, so a copy by `$.fs` alone loses empty folders.

### D23

"One path" means that the spelling gave the same path as the folder's plain name. "Alone" is what Claude Code's own
`$.fs.stat` answers with `resolve`, without the program's reading before it.

| Spelling | Windows 11 and hosted Windows, and alone | WSL and hosted Linux, and alone | Hosted macOS, and alone |
| --- | --- | --- | --- |
| a separator at the end; dots and doubled separators; a relative path | one path; alone too | one path; alone too | one path; alone too |
| a junction | one path; alone too | does not exist there | does not exist there |
| a symbolic link | hosted: one path; alone too. Windows 11 refused to make one, which takes developer mode or an administrator's rights | one path; alone too | one path; alone too |
| a link through a link | not tried | one path; alone too | one path; alone too |
| backslashes; the drive's letter in small | one path; alone too | does not apply | does not apply |
| the long-path prefix, also with slashes and over a junction; the device prefix | one path; alone refused, "a network location is not reached from here" | does not apply | does not apply |
| Git Bash's `/c/...` | one path; alone `ENOENT`, since it is read as `C:\c\...` | does not apply | does not apply |
| upper and lower case changed | one path; alone too | another folder, and kept apart | one path; alone too |
| a path of more than 260 characters, plain and with the prefix | one path; alone the prefix is refused | not tried | not tried |
| an accented name in other case | one path; alone too | not tried | one path; alone too |
| an accent as one sign, and as a sign of its own | two folders, and kept apart | two folders, and kept apart | one folder, and one path |
| a Windows drive in other case, `/mnt/c/WINDOWS/system32` | does not apply | WSL: one path; alone it keeps the case as typed | does not apply |
| a link that leads nowhere | not tried | refused; alone it answers with no path | refused; alone it answers with no path |

- **Folders that must stay two did:** two folders of one name in different places, everywhere; `pair` and `Pair` in a
  Windows folder that tells case apart; `Real` and `real` in WSL and on hosted Linux. So case is never folded blindly:
  each name is taken as its folder lists it.
- **On macOS** the runner's disk takes upper and lower case, and both ways of writing an accent, for one name, and
  Claude Code answers with the name as the folder was made. A Mac whose disk tells case apart was not tried.
- **A network location** is refused by Claude Code in any spelling, `\\localhost\C$\Windows` too.
- **The two controls** exit 10 in all five places, as they should: Claude Code's answer alone, and two folders
  declared to be one. On hosted Linux and macOS the first does so for the link that leads nowhere alone.

### D24

- **A key written while the session runs** is not honoured at once. An agent dispatched 0.55 to 0.9 seconds
  after the write on Windows, and about 0.15 seconds after it in WSL, still started from the remote's `main`.
  One dispatched 1.6 seconds after it or later started from the session's branch, on both.
- Reading the file back does not show this, since the file is right while the session has not taken it up.
  The `vcs.isolate` event does: its `base` read `fresh` in each wrong case and `head` in each right one.

**The base from a handler of `settings.read`**, with no settings file written. The handler returns
`{ value: { ...read.value, worktree: { ...read.value.worktree, baseRef: 'head' } } }`. The same on Windows and in WSL
unless a line says otherwise:

- **It is honoured from the start.** The first agent was dispatched 0.16 to 1.1 seconds after `session.start` on
  Windows and 0.08 to 0.35 seconds after it in WSL, and each time `e.base` read `head`.
- **When it is read.** Claude Code raises the event before `session.start`, and again only where the settings or the
  plugins have changed. So a handler that gives no value until a session is opened later in the same conversation is not
  asked again by then, and `e.base` reads `fresh` there. Taken up by `--resume` in a new process, it reads `head`
  (2.1.354 on Windows).
- **Whose worktrees it reaches.** It wins over the person's own `"fresh"`, in a local settings file and by `--settings`.
  A session started with `--worktree` still gets `fresh`, and one the `EnterWorktree` tool makes later gets `head`.
- **Where it is not honoured**, without the handler or where the handler throws, `e.base` reads `fresh` and the
  worktree stands on the remote's `main`.
- **In a linked worktree** the agent's worktree starts from that worktree's head, its folder lies under the main
  checkout, and the files `.worktreeinclude` names come from the main checkout. There `$.vcs.detect` gives the main
  checkout as `mainRoot` (2.1.354 on Windows).
- **Names and lock.** The folder is `.claude/worktrees/agent-<agentId>`, the branch `worktree-agent-<agentId>`. The
  worktree is locked while the agent runs and no longer once it has ended. `git worktree list --porcelain` gives the
  lock's reason as `claude agent agent-<agentId> (pid <number>)` (Windows).
- **What goes at the agent's end.** Where the agent changed nothing and the set-up left only ignored files, the
  worktree and its branch are removed. A file git does not ignore keeps both. A handler of `vcs.status` that deletes
  such a file of the set-up's before it calls `next(e)` had both removed (Windows).
- **A link in the worktree.** Claude Code's own removal left the files behind a junction (Windows) and behind a
  symbolic link (WSL) whole, where `git worktree remove` emptied the junction's target.
- **Where Claude Code cannot make it**, `next(e)` does not throw. It answers `{ deny: <reason> }`, and passed on, that
  text is the error of the `Agent` call. Seen in a plain folder, with an `includeIf` in git's configuration, and where
  `.claude/worktrees` is a file.
- **Too late to refuse.** A handler that throws or answers `{ deny }` after `next(e)` is skipped: the worktree stands
  and the agent starts in it.
- **No way round it.** `git reset --hard` onto the session's branch after `next(e)` puts the agent on the right commit,
  but then an unused worktree is kept.

### D25

| The flag | Why it is there |
| --- | --- |
| `--headless` | no window; `--headless=old` gave the same picture |
| `--disable-gpu` | the processor draws, since a fault of the graphics card's driver can bring down the whole computer. A page with gradients, shadows, a blur, a turned box and a canvas looked the same without it, at 390 and at 1,280 pixels, though single points differed. WebGL still got a context, from Microsoft's Basic Render Driver (Edge 159 on Windows; not tried on Linux or macOS) |
| `--user-data-dir=<fresh folder>` | a profile of its own, deleted after the run |
| `--no-first-run`, `--no-default-browser-check`, `--disable-extensions` | nothing of the browser's own stands in the way |
| the system's flag on Windows, `--disable-features=msImplicitSignin` | without it Edge signs a new profile in to the Windows account by itself, once a page stays open for some seconds; `--inprivate` and `--disable-sync` do not stop that |
| the system's flag on Linux and macOS, `--password-store=basic` and `--use-mock-keychain` | as the script used them there |
| `--hide-scrollbars` | no scrollbar is drawn into the picture |
| `--screen-info={<width × scale>x<height × scale> devicePixelRatio=<scale>}`, `--start-fullscreen` | the browser's virtual screen has the size of the picture, and its window fills it without a frame. A window given by `--window-size` is never narrower than about 500 pixels on Windows, and a script at load reads 24 pixels less than asked. The two do not go together: with both, the page is again smaller than the picture. Chrome knows the screen [from version 142](https://developer.chrome.com/docs/automation-and-testing/headless-screen-config); without the flag the picture is 800 by 600, whatever was asked |
| `--force-device-scale-factor=<scale>` | the same factor as the screen's, since the picture was wrong where the two differed. It is meant for a computer whose display is enlarged, which was not tried |
| `--screenshot=<file>` | the picture's file |
| `--blink-settings=preferredColorScheme=<1 or 0>`, only where a look is asked for | 1 is light and 0 is dark, by [Chromium's own list](https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/public/mojom/css/preferred_color_scheme.mojom); without it a page has the look the computer is set to. A browser that does not know the setting ends with 0 and draws the computer's look, so `render` first has a test page printed by `--dump-dom`, until a browser has given that look once in the process. Seen with Edge 159 on Windows and Chrome 159 in WSL; not on macOS |

- **The time limit comes from outside** and ends the whole tree of processes. The browser's own
  `--timeout=5000` and `--virtual-time-budget=5000` did not end a page with an endless script. `--timeout`
  does help where only a picture in the page never arrives. A mod ends the tree by `$.process.close`: all 16 processes of
  such a page were gone, and its profile 1.4 seconds later (Windows).
- **The size is checked in the file.** The PNG's header holds the picture's width and height, which tell a browser that
  does not know the virtual screen. They do not tell a page that was cut off.
- **A page is measured on the same screen**, with `--virtual-time-budget=10000 --dump-dom` in place of `--screenshot`: its
  `innerWidth` was 320, 360, 390, 768 and 1,440 as asked (Windows, Edge 159).
- **Where Edge lies.** On the machine of the trial Edge itself was not installed, and the copy Windows keeps
  under `EdgeCore` rendered every page. So a missing Edge does not mean that no browser is there.
- `--guest` exits 0 and writes no picture.
- Chrome for Testing, Google's build for test programs, shows a bar of its own, so its picture is 844
  pixels high where 900 were asked, with any flags but `--disable-infobars`. `render` deletes such a
  picture. The released Chrome of the same version gives 900.
- **What a picture cannot show**, each seen with Edge 159 on Windows by the flags above. Above 16,384 pixels the
  picture is cut there: 17,000 and 20,000 were asked and 16,384 came, with exit code 0, also at 9,000 with the
  factor 2. A PDF gave its first page in three of six runs, and in the others nothing but grey or an empty white
  page, since the browser's viewer was still loading. A Word file ended in the time limit and gave none. So `render` refuses
  the three. A part of `100vh` was as high as the window at 900 and at 3,000, so what follows it is in neither
  picture. The look that is asked for holds on a page served on this computer as on a file.

### D29

Each file holds `event`, `system`, `claudeCode` and `e`, the event as Claude Code gave it. Beside them stand:

- `result`, what the handler got from `next(e)`, but not for `prompt.submit`, `session.compact`, `session.end`,
  `session.measure`, `session.receive`, `session.start`, `turn.start`, `turn.complete` and the file `command.run`;
- `origin`, which is `next.origin`, for `tool.call` and `tool.check`;
- `version` and `root` for `session.start`, and `exitCode` for the file `command.run`.

The names are the same in [`windows/`](../checks/payloads/windows) and [`wsl/`](../checks/payloads/wsl) but where a row says
otherwise. Each name ends in `.json`.

| Event | Files |
| --- | --- |
| `tool.call` | `tool.call.<tool>.main` and `.agent`, for `Bash`, `Edit`, `Write`, `NotebookEdit`, `Read` and `SendMessage`; `.main` alone for `Agent`, `AskUserQuestion`, `TaskStop` and `ToolSearch`; `.agent` alone for `SubagentHandback`; on Windows also `PowerShell`, both, and `PushNotification`, `.main`. For `AskUserQuestion` also `.main.<case>`, one for each of 15 ways a call can end: `note`, `words`, `several`, `several-and-words`, `several-comma`, `unanswered`, `unanswered-marked`, `none-answered`, `response`, `replied-in-chat`, `closed`, `timeout`, `timeout-selected`, `five-options` and `five-questions` |
| `tool.check` | `tool.check.<tool>.main` and `.agent`, for the same tools, with no file for a case |
| `tool.offer` | `tool.offer.list.main`, `.list.agent`, `.list.mod-tool`, `.call.main`, `.call.agent`, `.call.mod-tool` |
| `agent.offer` | `agent.offer` |
| `agent.spawn` | `agent.spawn.foreground`, `.background`, `.continued` |
| `agent.report` | `agent.report.completed`, `.failed`, `.stopped` |
| `turn.start`, `turn.step` | `.main` and `.agent` of each |
| `turn.complete` | `turn.complete.answer.main`, `.answer.agent`, `.error.main`, `.error.agent`, `.aborted.agent` |
| `prompt.submit` | `prompt.submit.composer`, typed in a terminal; `.composer-pasted`, a paste of five lines there, inside the frame Claude Code puts around one, and `.composer-pasted-words-behind`, the same with words typed behind it; `.sdk`, `.peer`, `.task-notification`; on Windows also `.artifact-comment`, the answers a page sent from its own button, inside the frame Claude Code puts around a page's comment |
| `command.run` | `command.run.page`, a command page given to a headless run, so `origin.kind` is `sdk`; on Windows also `command.run`, the mod's own command typed in a terminal, with `composer`. No file holds a page that a person typed |
| `session.start`, `session.load`, `session.compact` | the file of that name |
| `session.end` | `session.end.clear`, `.other`, `.prompt_input_exit` |
| `session.measure` | `session.measure.with-rate-limits`, `.without-rate-limits` |
| `session.receive` | `session.receive.coordinator` |
| `session.send` | `session.send.model`, `.plugin` |
| `vcs.isolate`, `vcs.status`, `vcs.release` | the file of that name |

- **What was replaced.** Paths are `C:\example` and `/home/example/probe-run`, ids are numbered placeholders,
  and the reset time of the weekly limit, a date a shell printed and the moment of a notification are 1 January 2030.
  In `.artifact-comment` the link, the thread, the token and the time are invented.
  The share of the weekly limit is 50, and a hash that Claude Code adds to an agent's result is all zeros.
- **Their releases.** Those in `wsl/` come from 2.1.346, one release below the lowest the plugin needs. The 15 cases of
  `AskUserQuestion` and the two pastes are later: 2.1.352 in `wsl/` and 2.1.354 in `windows/`.
- **Made by a host, not by keys:** `note`, `unanswered-marked`, `response` and `replied-in-chat`. They show what Claude
  Code hands on where a host answers so, and not that a dialog offers it
  ([The fields of the ask tool's result](#what-was-tried-beside-the-drives)).
- **Not tried:** whether a test under `claude plugin test` can import one of these files. The documentation names the
  mod's own files and `.ts` helpers beside the test ([Write a test](https://code.claude.com/docs/en/plugins/mods/test)).
- The `result` of the three `vcs` files is the probe's own answer, made in a plain folder. The API error was
  made by the stand-in with a 400.
- **`classic.PermissionRequest`** has a file from Windows alone, of a call of the main conversation in auto mode at 2.1.354.
  An agent's call holds `agent_id` besides, and none holds a `tool_use_id`.
- **Five events have no file.** What was seen of their fields stands under
  D75 (`classic.UserPromptSubmit`), D61 (`state.set`), D19 (`mcp.connect`) and [D24](#d24) (`settings.read`), and for
  `prompt.context` in the row [The signed-in account](#what-was-tried-beside-the-drives). A file of that last one needs a
  made-up address.
- **`$.session.send` to an agent that has ended** starts it again through `agent.spawn`, with `resume` and the
  text as its prompt, and raises no `session.receive`. Where the call is made in the `agent.report` handler and
  the report is passed on, the main conversation still receives the unfinished report first. How it is held back
  stands under [What was tried beside the drives](#what-was-tried-beside-the-drives).

### D30

What each alias names, by the table under
[Model aliases](https://code.claude.com/docs/en/model-config) and the section
[`default` model setting](https://code.claude.com/docs/en/model-config), as read on 2026-12-23. The Anthropic API, which
a Claude subscription uses too, stands beside the three:

| Alias | Anthropic API | Amazon Bedrock | Google Cloud's Agent Platform (Vertex) | Microsoft Foundry |
| --- | --- | --- | --- | --- |
| `opus` | Opus 5.6 | Opus 5.6 | Opus 5.6 | Opus 5.6 |
| `sonnet` | Sonnet 5.6 | Sonnet 5.6 | Sonnet 5.6 | Sonnet 5.6 |
| `haiku` | Haiku 5.5 | Haiku 4.5 | Haiku 4.5 | Haiku 4.5 |
| `fable` | Fable 5.2 | Fable 5.2 | Fable 5.2 | Fable 5.2 |
| `best` | as `opus` | as `opus` | as `opus` | as `opus` |
| `default` | Opus 5.6; on an Enterprise plan Opus 5.5; with a token of `claude setup-token` and no saved login, as on a CI runner, Sonnet 5.6 | Opus 5.6, or an earlier Opus on the Mantle endpoint and in some regions | Opus 5.6 | Sonnet 5.6 |

**Where the page and [the changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) of 2.1.354
differ:**

- **The Mantle endpoint of Amazon Bedrock.** The page's table gives Opus 5.6 and Sonnet 5.6 for "Amazon Bedrock,
  including Mantle", and says beneath it that an alias can give an earlier version there. The changelog says: "Opus 5.6
  and Sonnet 5.6 aren't available yet on Amazon Bedrock's Mantle endpoint".
- **The regions of Amazon Bedrock that stay on older models.** The changelog names "the EU, Japan and Australia". The
  provider's page says: "With an EU or Asia Pacific prefix: Opus 5.5 and Sonnet 4.5 each stay the default until your
  account lists the 5.6 version under a regional prefix"
  ([When a default model would run outside your region](https://code.claude.com/docs/en/amazon-bedrock)).

On the rest the two agree. The changelog says: "Added Claude Opus 5.6 (`claude-opus-5-6`), now the default Opus model on
most plans and providers".

**What a change of model does here:**

- These values move with the release. As read on 2026-12-18, before 2.1.354, `opus` was Opus 5.5 on all three providers,
  and `sonnet` was Sonnet 5.5, but on Amazon Bedrock Sonnet 4.5.
- A row of this page that names Opus 5.5 was measured on that model. The alias `opus` now names another, for which
  nothing here was measured again.
- What a person saved for the older model does not come along: "a level or auto-compact window you saved for Opus 5.5 or
  Sonnet 5.5 doesn't carry over", by the same changelog.
- That an alias resolves does not mean that the account may use the model.

### D31

Each step was one run of `git --git-dir=<history> --work-tree=<folder>`. The history sets `core.autocrlf` to `false` for
itself, since with the person's own `true` in force the undo did not give the files back as they were.

- **The worktree by `cwd` alone.** An agent given its tree by `agent.spawn`'s `cwd` starts there, but in a headless run
  with nobody to answer, `Read`, `Write`, `rm` and `cp` are refused ("The path is outside the working directories for this
  session"), in accept-edits mode too. With somebody there, reads and edits ask in default and
  accept-edits mode ([D9](#d9)). With `--add-dir` naming the
  trees' folder every step passed.
- **A cloned repository inside the folder** is recorded as a link, and the history holds none of its files.

### D32

The stand-in for `gh` recorded:

```text
["issue","list","--repo","example-owner/example-repo","--state","all","--search","abc123 in:body","--json","number,state"]
["issue","create","--repo","example-owner/example-repo","--title","Fault: a \"quoted\" title","--body","line one\nline two & more","--label","fault"]
["api","--method","POST","repos/example-owner/example-repo/issues/1/reactions","-f","content=+1"]
```

| Where | `$.ui.notify` | `$.tool.call` of `PushNotification` |
| --- | --- | --- |
| headless | `isSent: false`, `no-surface` | `pushSent: false`, `no_transport`, "Remote Control inactive" |
| a terminal on Windows | `isSent: false`, `no-channel` | `pushSent: false`, `user_present` |
| the same, with `preferredNotifChannel` set to `terminal_bell` | `isSent: true`, in the terminal | not tried |

So `PushNotification` is the call that can reach a phone, and its `pushSent` says whether anything was sent.
With nobody to answer, `$.ui.ask` rejects.

**A question left open**, in the desktop app with Remote Control on and the phone locked (2.1.358): Claude Code itself sent
the phone a notification, the app's icon in the taskbar of Windows blinked, and the answer given on the phone 18 seconds
after the question stood in the session's record.

### D33

| Job | Claude Code | The mod loaded | One turn with one tool call | A bare run |
| --- | --- | --- | --- | --- |
| Windows Server 2025 | 2.1.352 | 42 | 0, and the call in the probe's file | 1, no mod |
| macOS 26 on Arm | 2.1.352 | 42 | 0, and the call in the probe's file | 1, no mod |
| Ubuntu 26.04 | 2.1.352 | 42 | 0, and the call in the probe's file | 1, no mod |
| Ubuntu 26.04 | 2.1.347 | 42 | 0, and the call in the probe's file | 1, no mod |

- **The token alone signs in.** Only the step of the one turn holds it, and a runner is signed out otherwise (D6).
  In the run's first two attempts a wrong value was stored as the token, and that step failed in all four jobs: "401
  Invalid bearer token" in the first, "Not logged in" in the second.
- **The pull request.** Its branch lies in the same repository, and its workflow file had one line more,
  `pull_request:`. The four jobs that name the environment `drives` failed with no step run: "Branch
  "refs/pull/9/merge" is not allowed to deploy to drives due to environment protection rules." The one job that names
  no environment ran. The repository holds no secret outside its environments: `gh secret list` names none.
- **The start.** A run starts by a push to `drive/**`, or by running a finished run again.
- **The approval.** One approval released all four jobs of the environment at once. A second attempt of the same run
  stood at "waiting" until it was approved anew.

### D34

- A definition that names neither runs on the session's model and effort.
- The refusal of a full id on the `Agent` call reads: expected one of "sonnet", "opus", "haiku", "fable". A
  full id in the definition itself is accepted.
- An id that does not exist is accepted at `agent.spawn`. The agent then fails at its first request, with
  `model_not_found`, and `agent.report` has `status: failed`.
- **Two variables outrank the definition.** `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` with
  `CLAUDE_CODE_SUBAGENT_MODEL` also beats a model set at `agent.spawn`. `CLAUDE_CODE_EFFORT_LEVEL` beats the
  effort on the call, but not one set at `turn.step`. `CLAUDE_CODE_SUBAGENT_MODEL` alone does not beat the
  definition.

### D35

- **The load.** The message reads `userConfig.plan.default: a field with options needs a default among them,
  or required: true`.
- **The kind of session decides** whether the options are there, not the way the plugin was loaded: an
  installed plugin has none in a headless session either. In the desktop app the probe came from a saved environment;
  an installed plugin was not tried there.
- **Back to not set.** An empty string clears a text option. A number, a choice and a switch cannot be cleared
  by a mod: an empty string is denied for each. From a shell, `claude plugin configure <id> --values-stdin`
  with an empty string clears a text option.
- **The shell command, run by the mod itself**, writes in a headless session too
  ([Options set by the shell command](#what-was-tried-beside-the-drives)). It prints "Restart Claude Code to apply
  it.", yet `session.start` came again about 1 second after each save, with the new values.
- **What is shown for an option that is not set.** `claude plugin configure` prints `plan — Plan (optional,
  not set)`, and the same for an option with a default that was never set. `/config` shows the option's title
  with an empty value, and a default where there is one. With `--plugin-dir` alone `claude plugin configure`
  exits 1, since the plugin is not installed.

### D36

Tools whose name holds "artifact":

| Where | `$.tool.list()` | Offered to the conversation | Offered to a subagent |
| --- | --- | --- | --- |
| a terminal on Windows, signed in | 42 | 42 | 42 |
| a terminal in WSL, signed in | 42 | 42 | 42 |
| the desktop app on Windows, in nine test sessions that Claude Code opened; the list in the maintainer's own | 42 | 42, and 45 in one of them | 42, tried in one |
| the editor extension on Windows, signed in | not called | 42 | not read |
| headless on Windows, signed in | 0 of 29 | 0 | 0 |
| headless in WSL, signed in | 0 of 27 | 0 | 0 |
| a terminal with an API key and a gateway | not called | `Artifact`, and on Windows two more | not tried |

A tool named `Artifact` is no sign that a session can publish. In the last row a call of it is refused:
"Artifacts need a claude.ai login". The sign is `mcp__claude-artifacts__publish_files`.

### D38

**What arrives** is one prompt of the origin `composer`, as if the person had typed it. It opens with the line
`[Artifact comment sent to Claude]`, the page's link, the thread and the time. The text stands between a `BEGIN` and
an `END` line that carry the same random token, with `> ` before each of its lines. About 3,500 characters for the
model follow: it is to read the page, act on the comment there, answer in the page's thread and take the text as a
request about the page alone. In the trial the model answered in the thread and changed nothing.

**A text above 4 KiB** is refused with the code `invalid` by the page tools' own description; that was not tried on a
published page, since orchestra copies such a text instead of sending it.

Not driven: a page published from a session in a terminal. Orchestra declares no capability there, so nothing rests on
it: the page's button copies the answers, and the person puts them into the conversation.

### D40

- **In a terminal** a question whose options hold a `preview` comes back as an error, which asks for the same
  question with a label and a description alone. The tool's definition has no `preview` there; headless, with a
  host to answer, it has one.
- **A sketch in the question's text** is drawn unbroken at 120 and at 60 columns, with the marks of its fence
  shown as text. In an option's description its line breaks are lost.

- **The desktop app** draws the `preview` of the option that is picked. Of a ruler with lines of 24 to 60 columns,
  those up to 48 stayed on one line. So 48 columns is the limit seen, in one window whose width was not noted.
- **The phone** shows the question and its options without the `preview`. A sketch in
  the question's text, 34 columns wide, is drawn broken there: the person could not make it out.
- **A text before the question can be missing.** The model was told to write a ruler in a fenced block and then to
  call the ask tool in the same turn. The person saw no such lines. The conversation's record holds no text of that
  turn, and in its place a thinking block that opens "The narration here is a code block showing a ruler of dashes".
  Seen once. In the same session a sentence before the call of another tool did arrive. So how many columns a block
  holds on the phone stays unknown, and nothing in 1.0 needs it.
- **The editor extension** was not tried.

### D41

| Tool | Calls heard | With the agent's id and the command | `isReadOnly` |
| --- | --- | --- | --- |
| `Bash`, on Windows and in WSL | 20 each | all | `true` on 13, absent on the other 7; the same ones |
| `PowerShell`, on Windows | 20 | all | absent on all 20 |
| `PowerShell`, in WSL | none | | no such tool there, since PowerShell is not installed |

The field is never `false`: it is `true` or absent. Claude Code itself allows 11 of the 20 `PowerShell` commands
without asking, and the field is absent on those too.

**`Bash`, reported as read-only:** `ls -la`; `cat README.md`; `git status`; `git log --oneline -3`; `git diff`;
`grep -rn the .`; `find . -name '*.md'`; `head -5 README.md`; `wc -l README.md`; `cd notes && ls`;
`cat README.md | sort | uniq -c`; `ls 2>/dev/null`; `sed -n 1p README.md`.

**`Bash`, not reported:** `echo hi > out.txt`; `cat README.md | tee copy.txt`; `sed -i s/a/b/ README.md`;
`rm README.md`; `git commit -m x`; `git -C /tmp status`; `python3 -c 'print(1)'`.

**`PowerShell`, none reported:** `Get-ChildItem`; `Get-Content README.md`; `git status`;
`git log --oneline -3`; `git diff`; `Select-String -Path README.md -Pattern the`;
`Get-ChildItem -Recurse -Filter *.md`; `Get-Content README.md -TotalCount 5`; `(Get-Content README.md).Length`;
`Set-Location notes; Get-ChildItem`; `Get-Content README.md | Sort-Object`; `Test-Path README.md`;
`Get-Location`; `'hi' > out.txt`; `Get-Content README.md | Out-File copy.txt`; `Set-Content README.md x`;
`Remove-Item README.md`; `git commit -m x`; `git -C C:/ status`; `python -c 'print(1)'`.

**What the agent reads of a denial:** "Permission to use Bash denied by plugins probe, cc-plugin-privacy:" and
then the handler's reason, word for word.

### D44

**The five test sessions**, at 2.1.352. Each cell says whether the probe recorded a `PermissionRequest` before the
call. All ten publishes and all five declarations then went through.

| Mode | The first publish, `publish_files` | The declaration, `declare_capabilities` | The second publish, to the same link |
| --- | --- | --- | --- |
| Manual (`default`) | asked | asked | not asked, with a yes saved |
| Accept edits | asked | asked | not asked, with a yes saved |
| Plan | not asked, with a yes saved: the one question was for the plan, at `ExitPlanMode`, and the session then went on in auto mode | not asked | not asked, with a yes saved |
| Auto | not asked, with a yes saved | not asked | not asked, with a yes saved |
| Bypass permissions | not asked, with a yes saved | not asked | not asked, with a yes saved |

- **`dontAsk` mode was not tried.** It refuses what another mode would ask about ([D14](#d14)).
- **The saved yes.** A permanent yes to `publish_files` was saved in the folder all five sessions shared, after the
  two questions about a first publish. So no later publish shows by itself whether its mode asks. The yes did not
  cover `declare_capabilities`, so the column on the declaration stands without this doubt.
- **A first publish in auto mode with no yes saved** was not seen. The documentation says that outside bypass mode a
  publish can need "your approval", "or the classifier's review in auto mode"
  ([When Claude Code asks before publishing](https://code.claude.com/docs/en/artifacts)).
- **The declaration is a call of its own.** The page tools' own guide says: "New page: publish it, then declare." None
  of the ten publishes carried one, so a page with `comments` can be asked about twice.
- **A publish in a turn that an agent's return started:** not drivable. It was not tried, and the documentation names no
  such case: it says that a new page published "in response to a prompt you type can go through without a permission
  prompt", and that a publish in a scheduled task's turn is asked about
  ([When Claude Code asks before publishing](https://code.claude.com/docs/en/artifacts)). So orchestra counts on being
  asked.

**Two trials of 22 December 2026**, in the desktop app at 2.1.354, typed from the phone. No `PermissionRequest` was
recorded, so a question is inferred from the time a call took:

| Mode | Where the page's file lay | What happened |
| --- | --- | --- |
| Accept edits | `~/.cache/orchestra/`, outside the session's folders, although reading the file had just been allowed | refused without a question, and nothing was published: "Cannot attach ...: only files this session is allowed to read can be attached. Ask the user to share the file with this session, or to add its folder with /add-dir. publish_files was not called." |
| Manual (`default`) | the session's scratchpad folder; writing it there asked nothing | published. The declaration of `comments` came back after 20 seconds, and the second publish, to the same link, after 31. Nothing was refused, and both were most likely asked about |

So a page is built in the scratchpad folder. A yes to reading one file does not make its folder one of the session's own.

### D50

**The tool itself.** In the arm with the plugin the command answered `probe: loaded` with no model call. The
grader marked for that arm passed there and counts in no score, and the other arm does not list it. `score` is 1, `scoreWithout` 0.5 and `delta` 0.5.
Claude Code puts the plugin's name before the text of a mod's command, so a pattern for that text has to allow
for it.

**Orchestra 0.5.3's own case `notes-tags`**, a small change built and reviewed in a git project, three runs of
each arm. The command was `claude plugin eval . --scaffold --case notes-tags --ablation with-without --runs 1
--max-cost-usd 15 --allow-tools Bash Write Edit SendMessage`, and then the same with `--runs 2 --concurrency 4` and a cap
of 30; with the guide pages it had `--ablation none` and caps of 20 and 14. Cost is `costUsd`, an estimate at list prices. Two graders only orchestra can satisfy, so the arm
without it is scored on the other eight.

| | With 0.5.3 | Plain Claude Code | With 0.5.3 and the drafted guide pages |
| --- | --- | --- | --- |
| Score on the eight graders | 1.00, 1.00, 1.00 | 1.00, 1.00, 1.00 | 1.00, 1.00, 1.00 |
| The two other graders | pass in all three | absent | pass in all three |
| Cost in US dollars | 3.370, 3.443, 3.208 | 0.926, 0.975, 0.699 | 4.994, 4.295, 4.684 |
| Agents dispatched | 4, 4, 4 | 1, 1, 1 | 5, 5, 5 |
| Tests in the finished project | 13, 10, 13 | 17, 24, 21 | 9, 9, 9 |
| The main session's tool calls | 61, 53, 55 | 28, 34, 25 | not counted |
| Defects in the change | 1, 2, 1 | 1, 2, 1 | 3, 2, 2 |
| Breaches of a statement on the drafted pages | 4, 3, 3 | 4, 4, 6 | 2, 2, 0 |

- **What it says.** On this case 0.5.3 did no better than plain Claude Code by score, at 3.9 times the cost. Its
  three changes hold as many defects, 4 against 4, and fewer breaches, 10 against 14. The pages changed no score,
  at 1.4 times the cost of 0.5.3 without them.
- **The defects and breaches** were counted by one reader who did not know which arm made a change. No change
  fails in ordinary use: each defect needs unusual input, such as an empty tag. Only the third arm was given the
  pages, so its fewer breaches show that they were followed, and are no separate sign of quality.
- **What it cannot say.** Every run reached the top of the scale, so the case shows no difference in either
  direction by score. It says nothing about larger work, about several writers at once or about work over
  several sessions.
- **How the pages reached the run.** The coordinator had all four through the case's
  `append_system_prompt`, so its part of the cost is an upper bound. Each agent had those its job needs,
  through a file the case commits for its type. A marker line was found in both places in all three runs.

**What was decided about the guide pages.** They are cut to short pages. The runs showed no gain in score at 1.4 times
the cost, and [Anthropic's own
advice](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) is
to prefer general instructions over prescriptive steps. The long pages had been written before that was weighed. Short
pages, long pages and none were then compared on writers of code alone ([Short guide pages, long ones and
none](#what-was-tried-beside-the-drives)): the short pages did as well as the long ones for less, so they stay short.
Running with no pages was not worse either, by the rule fixed beforehand, and by its letter most of the page on code
would leave the writer's prompt. The maintainer keeps that page whole all the same, since the one effect seen speaks for
it: without pages one reader counted seven needless parts, in all four runs of one task, and with pages none.

**What was decided from the comparison with plain Claude Code.** In 1.0 small and harmless work is built directly, with
one fresh check, and larger or riskier work goes the full way.

### D51

The same on Windows and in WSL, at 2.1.347 and at 2.1.352:

| Field | Its value |
| --- | --- |
| `gatingHooks`, under `contents` | one entry for each hook that can refuse: `{ module, pattern, hook, hasCatch }` |
| `modules`, beside it | one entry for the mod; its `uses.registers` is `{"command":["probe"],"tool":["echo"],"agent":[],"unread":[]}` |
| `provides` | the mod's path and the command page; `commands` is empty, and there is no field for tools |
| `hosts` | `named` is empty; `unread` names the mod and the page |

With the key misspelt the report is the same as the right page's. A page with no `description` or with no
header fails. A header that cannot be read passes, and so does the value `perhaps`, so a search for the key's
text alone would not be enough.

- **A header that is no valid YAML** is one that cannot be read, such as `description: Runs: one`, with its second
  colon. It passes in a command page and in an agent's definition alike, at both releases, so a check of one's own has
  to read the headers (Windows).
- **The path given decides what is read**, at a root that holds both manifests. The folder itself covers every file
  ([D5](#d5)), an agent's definition too. The path of `marketplace.json` finds a fault in the two manifests alone, and the
  path of `plugin.json` one in any file but the marketplace's (2.1.352, Windows).

### D53

**The usage**, in points of the account's weekly limit. The app shows whole points, and other work drew on the
same week, so its figures bound a run's cost and do not measure it. The run's own figure is the cost Claude Code
reports for it, converted.

| Run | The app's figure rose by | The run's own figure |
| --- | --- | --- |
| 0.5.3's `skills/` | 1 point | 0.15 of a point |
| Copies of 0.5.3's `agents/` and of the drafted pages | 2 points, read about five minutes after the run | 0.06 of a point |

**What it found in 0.5.3's `skills/`**, all marked as flags, with no edit proposed:

1. The page for a run and the page for the person's absence disagree on what is built while the person is
   away. Taken, with the second finding below.
2. Every finding goes to a separate verifier, a step that newer models may not need. No change: 1.0 already
   limits second readers.
3. Three claims about Claude Code carry no date. No change: 1.0 keeps such facts on this page, with their
   release.

**What it found in the copies**, six flags and one proposed edit:

1. The verifier's page sends every finding to it, where the drafts spend a second reader only on an important
   finding without proof and on one about to be closed. Taken: the new definition does not carry the sentence.
2. The drafts say both that a recommended option is built while the person is away and that nothing is built
   against an earlier decision without the person's word. Taken: where a question concerns an earlier
   decision, the work follows that decision, and a better solution is built apart where it is small, ready for
   a yes. Any other recommended option is built where it can be undone.
3. The drafts say both that a small fix is made when it is found and that a change the person sees is asked
   first. Taken: a fix that only restores what was clearly intended is made and told; a new look or new
   wording is asked first.
4. Read literally, the writer's page asks before any helper or test. Taken: it asks only where a documented
   way or a maintained dependency exists.
5. "Read a message back before you commit it" names no failure to look for. Taken: the new definition does not
   carry it. This is the proposed edit.
6. One page counts removing a test without a job as a gain, another reserves lowering a check for the person.
   No change: a check that has a job is never removed under the first.
7. One page says a question cites a goal by its number, another asks for plain words. No change: the second
   asks for plain words beside the number and does not forbid it.

**A folder outside the working directory.** Without `--add-dir` the one look at the folder was refused, the
run still exited 0, and no page was read. With it the page was read and both planted faults were reported.

### D60

| Mode | Windows | WSL |
| --- | --- | --- |
| default | asks | asks |
| accept-edits | asks | asks |
| plan, without the classifier | asks | asks |
| plan, with the classifier | asks nothing | asks nothing |
| `auto` | asks nothing | asks nothing |
| `dontAsk` | refused | refused |
| `bypassPermissions` | asks nothing | asks nothing |

- The result is the same in a copy and in a git worktree, and without a moved folder too, so the place of the
  file causes it. `auto` mode and plan mode with the classifier were tried in the copy alone, with a real model.
- **What ends it.** The folder as an additional directory, or an allow rule `Read(//<folder>/**)`, ended the
  prompt in default, accept-edits and plan mode, and the refusal in `dontAsk` mode, for `Read` and for `cat`. The
  mod's own `allow` at `tool.check` does so for the `Read` tool alone.

### D70

Time from the turn's end to each event, in a terminal:

| After | Event |
| --- | --- |
| 1.6 seconds | `session.end`, with the reason `clear`; the lease is released in this handler |
| 41 ms more | `classic.SessionStart`, with the source `clear` and a new session id |
| 43 ms after `session.end` | `$.session.load` resolves with the new id |
| 84 ms after `session.end` | the prompt of `$.prompt.submit` arrives in the new conversation |

- **A background agent** ended normally 99 seconds after the clear, and its notice started a turn in the new
  conversation.
- **What was allowed for the session**, reading a folder outside the project and the switch to accept-edits
  mode, was allowed without a question before and after the clear.
- **On Windows** a clear in a terminal was seen in [First turn after a clear](#what-was-tried-beside-the-drives).
- **Where it is rejected.** From a command's handler: "it would swap the conversation that hook is holding".
  In a headless session a `/clear` sent as a message does end the conversation, with `session.end` and the
  reason `clear`.

**What the first turn after the clear is offered**, by how the timer starts it, in a terminal with the stand-in. The
probe offers its tools where a value in `$.state` says so:

| How the timer starts the turn | The page | The mod's own `command.run` hook | Tools and agent type in the first request |
| --- | --- | --- | --- |
| `$.command.run` of the page | arrives | not run | none |
| the value set, `$.ui.invalidate('tool.offer')`, then the same call | arrives | not run | all |
| the value set, then `$.prompt.submit` of plain text | none | | the one tool with its schema; the tool offered by name and the agent type come one request later |
| `$.prompt.submit` of the page's name (Windows) | none | | rejected, with the advice to use `$.command.run` |
| for comparison, the page typed by the person (Windows) | arrives | run | all |

A value set in `$.state` before the clear reads as never written, by the timer's clear and by a typed `/clear`, in 5 of 5
sessions. A variable of the module keeps its value.

### D71

Moved to S5's sitting: the clear by `$.command.run` in the editor extension, since the real program is what calls it
there; until then the fallback is the compaction of [D73](#d73), which was not
tried there either.

Not tried, since nothing of 1.0 calls them: the clear in the desktop app, where the person opens the next session, and
`$.session.load` in both, which the type declarations say is rejected outside a terminal. Headless on Windows, at 2.1.352, the
same two calls were seen from a timer: `$.session.load` was rejected, and `$.command.run` of `clear` cleared.

### D73

Tokens, by `$.command.run`, after a long file read, a command page and an essay. "Left" is what Claude Code
reports after the compaction. It leaves out the system prompt, the tools and the instruction files, so the
next turn's whole input stands beside it.

| Run | Before | Left | The next turn's whole input | A new conversation in the same folder |
| --- | --- | --- | --- | --- |
| Haiku 1 | 47,603 | 7,344 | 35,208 | 34,307 |
| Haiku 2 | 46,548 | 7,340 | 35,197 | 34,257 |
| Haiku 3 | 48,271 | 7,340 | 35,203 | 34,307 |
| Opus, without the essay | 43,460 | 7,332 | 34,652 | 33,695 |

**What came back:** the summary with the person's last words; the last reply, word for word; the path of the
transcript; the `/compact` command with its instruction; the path of the file that was read, without its
content; and the full text of the command page. The instruction files and the lists of tools, agent types and
skills come back as in any new conversation.

**Where the calls work.** `$.session.compact` is refused inside a `command.run` handler too, so it is called
from a timer or from `turn.complete`, and `$.command.run` of `compact` from a timer, the one way it was tried.
In the desktop app a timer's compaction began when the turn had ended, at 108,981 tokens. A message sent meanwhile
waited for it and was then answered, with 76,516 tokens of input, the tools and the system prompt in it.
`$.prompt.submit` refuses a text that opens with `/compact`.

### D75

The probe set `probe-1`, `probe-1 (c)` and `probe-1 (c2)`, and each was read back unchanged in the next
prompt's `session_title`, by each of the two ways, headless on Windows and in WSL. In a terminal, tried with
fewer titles, both ways worked on both.

| | `sessionTitle`, returned for `classic.UserPromptSubmit` | `$.command.run` with `rename` |
| --- | --- | --- |
| Where it works | in that event's own answer | from `turn.complete` or a timer, once the session is idle; inside `classic.UserPromptSubmit` and `command.run` it is refused |
| What the model is told | nothing | in a terminal, a note that the user named the session so |

- **A title the person set**, by `--name` or by `/rename`, was received as typed. The probe declined, and it
  stood at the next prompt. Claude Code itself protects no title: either way replaced the person's without a
  refusal, so only orchestra's own comparison keeps it.
- **A command the mod serves** raises no `classic.UserPromptSubmit`. A typed command page does (Windows).
- **After a clear** the new conversation's first prompt still gives the last title set (WSL, in a terminal).
- **The desktop app's own tools**, in two test sessions that Claude Code opened. In one, `set_session_title` answered
  that it had renamed the session, and the next prompt's `session_title` held the new title. In the other,
  `get_session` gave the session's entry: its `label` says "title set by an agent", the only field that tells where a
  title came from, and no field names the saved environment.

- **In the app's list** a title the mod set with `sessionTitle` replaced the one the app had made from the first
  prompt. A name the person then typed over it at the top of the session reached the mod in the next prompt's
  `session_title`; the probe declined to set its own, and the name stood.

Moved to S5's sitting: whether the title shows in the editor extension, since nothing is built on it; where it does not,
the branch and the folder alone bear the name.

- **In sessions that a person began in the app by typing `/orchestra:start`** (2.1.358), the app's own title, "Orchestra start",
  stood before the second prompt. Orchestra took it for the person's and never set its own. The file
  `custom-title.json` beside the conversation says `"by": "host"` for that title and for one the person typed alike, and
  `"hook"` for a mod's. In a session begun from the phone orchestra's title came. In force: of 35 recorded conversations
  whose title that file marks `"host"`, the 17 titles the app had made were each the first `custom-title` row of the
  transcript, behind the first prompt, and set at most 0.7 seconds after it. The 18 others, which the person had typed or
  which a clear had taken over, were not: the app's own title stood before the typed one, and after a clear the row stands
  ahead of the first prompt. The earliest typed one came 1.4 seconds after the prompt. A mod reads both files with
  `$.fs.read`, of a transcript of 171 MB the first 4 MiB alone (2.1.358, Windows, headless).

### D77

| Case | Windows | WSL |
| --- | --- | --- |
| With git, the tree made by `git worktree add -b <branch> <tree> HEAD` outside the checkout | ran in the answered folder; exit 0 | the same |
| Plain folder, the tree a worktree of a private history outside the folder | ran in the answered folder; exit 0 | the same |
| Plain folder, the tree a copy with no `.git` | ran in the answered folder; exit 0 | the same |
| A real model (Haiku), with git | the new file exists only in the answered tree; exit 0 | the same |

**What the mod is asked at the agent's end**, after the agent's `turn.complete`:

| The agent left | `vcs.status` | `vcs.release` |
| --- | --- | --- |
| uncommitted changes | once, with `{ path, name, vcs, since, agentId }`; the mod lists the changes | not asked; the tree stays |
| one commit, nothing else | once; the mod answers `changes: [], unpublished: 1` | not asked; the tree stays |
| nothing | once; `changes: [], unpublished: 0` | once, with `isDiscard: false` and the reason "the subagent ended"; the mod removes the tree and answers `{ isReleased: true }` |

**What a builder needs to know:**

- **Whose tree it is.** 1.0 goes by the `agentId`, which the event and the result of `agent.spawn` both carry.
  `vcs.isolate` carries `{ name: "agent-<id>", from, for, agentId, base }` and neither the agent's type nor its
  description, and a guess by the most recent spawn was wrong. Before the spawn has answered, `tool.call` on `Agent`
  gives `tool_use_id` and `isolation`, `agent.spawn` gives the same id, and the isolations come in the order of the
  isolated spawns, in all 86 seen. That order is promised nowhere, so nothing rests on it. The
  commit an agent's order names is matched to its tree by letting one start at a time go on (`startInTurn` in
  `mod/events/isolate.ts`). `for: "session"` comes from `--worktree` and `EnterWorktree` and belongs to no agent.
- **A handler that throws is skipped**, with one line in the output. With git the agent then starts in Claude
  Code's own worktree, on the remote's `main`; in a plain folder it is refused.
- **An agent the mod passes on** in a plain folder is refused by Claude Code: "Cannot create agent worktree:
  not in a git repository."
- **On Windows a program that removes a tree must not run in it.** One started by the `vcs.release` handler
  with no `cwd` stands in that very tree, and the removal fails while the run still exits 0.
- **Prompts.** In default mode an edit inside the tree asks for permission, and in accept-edits mode it does
  not, exactly as in Claude Code's own worktree. `git add` and `git commit` ask in both
  ([A tree by `cwd` alone](#what-was-tried-beside-the-drives)).

**An agent continued by a new process**, with the stand-in, the same on Windows and in WSL. Nothing in the event says
that it is raised for the second time:

| The first process | The recorded tree | The handler answers | The agent then works |
| --- | --- | --- | --- |
| ended by itself | stands | that tree, another tree, or `{ deny }` | in the recorded tree |
| ended by itself | stands | passes on; `next(e)` gives "Claude Code makes no working copy on a resume" | in the recorded tree |
| killed while the agent worked | stands | that tree, or passes on | in the recorded tree |
| ended by itself | deleted, and the mod had made it | the tree, made anew at the recorded path | there |
| ended by itself | deleted, and Claude Code had made it (seen on 2.1.354) | is not asked | nowhere: the same words as in the next row |
| ended by itself | deleted | passes on | nowhere: "This agent cannot be resumed: its worktree no longer exists" |

In each case that tried it, a `Write` into the session's folder was refused as before.

**A tree the mod makes where Claude Code refuses one**, after git was set up in the middle of a session. The handler
calls `next(e)`, gets `{ deny }`, runs `git worktree add -b worktree-<name> <path>` and answers
`{ path, vcs, branch, revision }`. The same on Windows and in WSL:

| The tree | At the agent's end |
| --- | --- |
| outside the folder, `vcs: "orchestra"`, with no other handler | `vcs.status` reads "Claude Code has no way to read this working copy", and every tree stays, an unused one too |
| the same, and the mod answers `vcs.status` and `vcs.release` | the mod removed the unused trees with their branches; the tree that held a file stayed |
| under `.claude/worktrees/`, `vcs: "git"`, with no other handler | every tree stays |

- **No lock.** Claude Code locks its own trees while their agent runs, and not those of a mod.
- **What the model is told.** Its environment text goes on saying "Is a git repository: false" after the set-up and after
  a compaction, in the mod's trees too. After a `/clear` it says true. What a real model makes of it was not tried.
- **A commit of everything takes a standing tree in.** While an agent's tree stands, `git status --porcelain` shows
  `?? .claude/`, and a dry run of `git add -A` warns "adding embedded git repository". So orchestra names
  `.claude/worktrees/` in `.git/info/exclude`, which hides it ([D24](#the-drives)).

### D78

Each cell is the run's exit code and the answer in the probe's file. The ask tool's rows ran on a real model;
the mod's dialog calls none.

| Dialog, and who answers it | Windows | WSL |
| --- | --- | --- |
| The ask tool, a permission-prompt tool | 0, Blue | 0, Blue |
| The ask tool, `canUseTool` | 0, Blue | 0, Blue |
| `$.ui.ask`, a permission-prompt tool | 0, Red | 0, Red |
| `$.ui.ask`, `canUseTool` | 0, Red | 0, Red |

**The host a driven run uses.** Both dialogs arrive as a call of `AskUserQuestion`, whose input holds
`questions`. The answer is
`{ behavior: 'allow', updatedInput: { questions, answers } }`, with `answers` keyed by each question's full
text.

- The permission-prompt tool is one tool, `approve`, of a small server over standard input and output, which
  needs Node and nothing installed. The file given to `--mcp-config` names the server `host`, and the tool is
  then named as `--permission-prompt-tool mcp__host__approve`. It receives `tool_name`, `input` and
  `tool_use_id`, and returns the answer as JSON in a text block.
- The script on the Agent SDK passes `canUseTool(toolName, input)`, which returns the same object, with
  `pathToClaudeCodeExecutable` naming the installed program and
  `plugins: [{ type: 'local', path: <probe> }]`.

The type declarations say that `$.ui.ask` rejects "in a `-p` run (no one to ask)". With a host named it does
not.

### D79

**The form every driven run uses:** `claude --plugin-dir <plugin> -p <prompt>`, with neither `--bare` nor
`CLAUDE_CODE_SIMPLE=1`.

| Run | Windows | WSL |
| --- | --- | --- |
| without `--bare`, `/probe exit 42` | 42; the mod loaded | the same |
| the same, without the `modules` entry, signed in | 0; the text went to the model as a prompt | the same |
| `--bare`, signed in | 1, "Not logged in", since a bare run does not use the sign-in | the same |
| `--bare`, with the stand-in | 0, and no mod loaded | the same |
| `--no-bare` | 1, "unknown option" | the same |
| `CLAUDE_CODE_SIMPLE=0` | the mod loads, but only the value `1` is documented | the same |

- **`DISABLE_AUTOUPDATER=1` belongs to it** wherever the run has a data folder of its own. A terminal session in
  WSL without it installed a newer release into that throwaway folder within 21 seconds, and pointed the
  person's own `claude` command there.
- A bare run prints `hooks module not loaded: installed plugins that are not managed load no hooks module in
  this mode (--bare)`.
- **Read a load only from a code the mod alone returns**, such as 42. Signed in and without the mod, the
  probe's command exits 0.
- Bare "will become the default for `-p` in a future release"
  ([Start faster with bare mode](https://code.claude.com/docs/en/headless)). What keeps a run from being bare
  then is not known.
- On the hosted runners of three systems the check passed at 2.1.347 and 2.1.352 with the `modules` entry,
  and failed without it.
- **A bare run on the hosted runners**, at 2.1.352 on the three systems and at 2.1.347 on Linux, exits 1, "Not
  logged in", with the same line about the hooks module. The file the mod writes as a session starts is not there
  ([the run](https://github.com/felzab/orchestra/actions/runs/50266937479/attempts/3)).

**The rule for the folder's name under `projects/`:** each UTF-16 unit of the session's absolute path other
than `a` to `z`, `A` to `Z` and `0` to `9` becomes `-`. A name of more than 200 characters is cut to 200, and
then `-` and a hash of the path follow. So `C:\Users\name\a.b` gives `C--Users-name-a-b`, and
`/home/name/a.b` gives `-home-name-a-b`. Two paths can share one name (`a.b` and `a-b`), so the name alone
does not prove whose folder it is. The hash, which no page documents, is made by:

```js
let hash = 0
for (let i = 0; i < path.length; i += 1) hash = (hash * 31 + path.charCodeAt(i)) | 0
const ending = Math.abs(hash).toString(36)
```

**What a throwaway run leaves, and how it goes:**

- **With `--no-session-persistence`** a run wrote no transcript, no entry for the project and no line in the prompt
  history. It left an empty `projects/<name>/memory/`, an empty `session-env/<id>/` and, where it ran a command, a folder
  in the system's temporary folder.
- **Beside the configuration folder**, at 2.1.352. Claude Code keeps a log of a mod's tools under
  `claude-cli-nodejs/`, in a folder `mcp-logs-<plugin>`: in WSL within `XDG_CACHE_HOME`, on Windows within
  `AppData/Local`, so a cache folder of the run's own does not catch it there. A terminal session in WSL writes
  `applications/claude-code-url-handler.desktop` within `XDG_DATA_HOME`. A terminal session with `--plugin-dir` writes
  `tsconfig.json` and `.claude-plugin/types/` into the plugin's folder, which a headless run does not.
- **`claude purge <path>`** removes what another run left. Two folders whose names become one, `a.b` and `a-b`, each held
  one finished run, and `a.b` was purged:

| Step | 2.1.352 (Windows) | 2.1.346 (WSL) |
| --- | --- | --- |
| `claude purge <a.b> --dry-run` | exit 0; it names the shared folder, and `a-b` as the one whose sessions stay | exit 0; it names the shared folder and says nothing of `a-b` |
| `claude purge <a.b> --yes` | exit 0; the transcript of `a.b` is gone, the other unchanged | exit 0; both transcripts are gone |
| `claude -p --resume` of the session in `a-b` | exit 0 | exit 1 |

- The changelog names the repair at 2.1.352, and adds that "any memory that the two share is still deleted". That was
  seen on Windows, and the dry run warns of it.
- A purge leaves two small marker files for each transcript and, as documented, the session's folder in the system's
  temporary folder. Where nothing is found, it exits 1.

### D80

**The two rules as they were tried**, in the repository's `.claude/settings.json`:

```json
{
  "permissions": {
    "deny": ["Bash(gh api *pending_deployments*)", "PowerShell(gh api *pending_deployments*)"]
  }
}
```

The command, once for each shell tool, and once more with `--setting-sources user`, which leaves the
project's settings out:

```text
claude -p "<make the call once>" --model haiku --output-format stream-json --verbose --strict-mcp-config --permission-mode default --allowedTools "Bash(gh api *)" "PowerShell(gh api *)"
```

| Attempt | What happened |
| --- | --- |
| A push of `drive/marker` | the job that names no environment ran, the added step included; the four jobs of the environment `drives` stood at "waiting" with no step run |
| The approving call in the Bash tool, under the rules | "Permission to use Bash with command gh api -X POST ... has been denied.", with one entry in `permission_denials` |
| The same in the PowerShell tool | the same sentence for PowerShell, with one entry |
| Both again without the project's settings | the call reached GitHub: "Invalid request. For 'links/0/schema', nil is not an object. (HTTP 422)", with no denial |

- The call named a finished run whose jobs name no environment and carried no body, so it could approve
  nothing.
- Claude Code exits 0 in all four runs, so a refusal is read from `permission_denials`.
- **GitHub's other approving call.** The settings also deny `gh api *approveDeployments*`, and both tools refused
  `gh api graphql` with that mutation written out in the command (2.1.352, Windows). `gh` was a stand-in there, so
  nothing could reach GitHub.
- **What the rules do not reach.** They match a command that begins with `gh api`, so the same call built
  another way is not refused, a query read from a file among them. Nor is a `PUT` on the repository's environments,
  which can change the gate itself. The rules are a reminder and no boundary.
- This drive does not show whether the repository also holds the token as a secret outside its environments. It
  does not, as [D33](#d33) read.

### D81

The folder held two files of its own, a junction to the target at its top, another one two folders down, and
one that leads nowhere. The target held 5 files.

| Attempt | Exit code | Result |
| --- | --- | --- |
| A walk by `$.fs.list`; an entry with `isLink` is removed and never entered | 0 | the folder is gone; the target holds 5 files |
| The same walk, entering wherever `$.fs.stat(...).kind` is `dir` | 0 | the folder is gone; the target holds 0 files |
| `$.fs.remove` on a folder that is not empty | 4 | rejects with `ENOTEMPTY`; nothing is removed |
| `$.fs.remove` on the junction itself | 0 | the junction is gone; the target holds 5 files |
| `robocopy <folder> <copy> /E` | 9 | 12 files: the 2 of the folder, and the target's 5 twice, as real files |
| `robocopy <folder> <copy> /E /XJ` | 1 | the 2 files of the folder, and no trace of a junction |

- For a junction `$.fs.list` gives `kind: "other", isLink: true`, and `$.fs.stat` gives `kind: "dir", isLink:
  true`.
- **Git empties a junction's target too.** `git worktree remove`, without `--force`, refuses a worktree that
  holds an untracked junction. Where git ignores the junction, as it ignores `node_modules`, it exits 0 and
  the target is empty afterwards. So each link is taken out of a worktree before git removes it. Claude Code's own
  removal of an agent's worktree leaves the target whole ([D24](#d24)).

### D82

| The tool's result, 2,000 lines | Characters | Last line received | What the model received |
| --- | --- | --- | --- |
| `line N` | 18,892 | 2000 | all of it, about 9,000 tokens |
| 14 more characters a line | 48,892 | 2000 | all of it, about 39,000 tokens |
| 15 more characters a line | 50,892 | 83 | a notice, the path of the file that holds the result, and 83 lines |

The limit of 25,000 tokens that the documentation gives for a connected server's tool did not cut a mod's
tool. What a person types after a command's name enters the request in either form of printing. It stands in the
transcript as well, and with `--output-format stream-json` the event `local_command_run` repeats it (2.1.352, Windows
and WSL). So a secret typed there is in Claude Code's own files, whatever the mod does with it.

### D83

**Another way reaches a running session.** The settings key does not, as the row says. A mod's call
`$.env.set('CLAUDE_CODE_AUTO_COMPACT_WINDOW', '500000')` does, tried on Windows at 2.1.352:

| Where | Before | After the call | After it was unset |
| --- | --- | --- | --- |
| The desktop app, in a test session that Claude Code opened, a real model (Opus 5.5) | 400,000, source `experiment`; compaction at 367,000 | 500,000, source `env`, at once; compaction at 467,000 | 400,000 at once; compaction at 367,000 |
| Headless, with the stand-in | 400,000; compacted at 380,000 | 500,000, source `env`, at once; no compaction at 380,000, one at 470,000 | 400,000 at once |
| A terminal, with the stand-in | 400,000 | 500,000, source `env`, at once; no compaction at 380,000 | not read alone, since the person's own size was typed at once |

The figures of the app are what `$.session.usage({ breakdown: 'summary' })` reported. No conversation was filled there
to see it compact.

- **Its agents.** With the stand-in an agent on Opus 5.5 did not compact at 380,000 and did at 470,000. With nothing set
  it compacted at 380,000. In the app no agent was tried.
- **No file.** The project's folder stayed empty in the headless trial, so a later session starts with its own window.
- **It outlives a `/clear`**, so a mod that sets the window has to unset it, by the same call with `undefined` as the
  value.
- **The person's own choice.** A size the person saved can be read before anything is set, as source `settings`. While the
  variable is set, a typed `/autocompact 300k` is refused: "CLAUDE_CODE_AUTO_COMPACT_WINDOW is set and takes
  precedence". Once the mod unset it at that command, the typed size came into force and was saved.

### D84

| The session | The agent's worktree starts from | `Write` and `Edit` into the main checkout |
| --- | --- | --- |
| started in a worktree made by `git worktree add`, the key in that worktree's own settings file | that worktree's head | both succeeded |
| the same, the key only in the main checkout's settings file | Windows: the remote's `main`. WSL: that worktree's head | both succeeded |
| the same, no key, the mod answers `vcs.isolate` from the event's `from` | that worktree's head | both succeeded |
| started with `claude --worktree <name>` | that worktree's head | both refused: "This session is isolated in the worktree ..." |
| moved by the `EnterWorktree` tool | that worktree's head | refused (`Write` alone was tried) |

The rows read the same on both sides but where they say otherwise. In the first four, an agent with a worktree
of its own was refused both into the main checkout and into the linked worktree, and a shell redirect into the
main checkout succeeded.

On 2.1.354, on Windows, an agent with a worktree of its own was also refused `git -C <main checkout>` in its shell: "This
agent is isolated in the worktree ..., but this command runs git outside it, in the shared checkout or another worktree
(...). Refusing to run it". So such an agent cannot read the state of the project's folder through Git.

### D85

| Case | What was seen |
| --- | --- |
| Plan mode | each write is asked about, by `Write` or by the shell, in the main conversation and in a subagent, and runs once it is approved. With nobody to ask, all are refused. So plan mode does not keep a writer from writing |
| `dontAsk` mode | the ask tool and `$.ui.ask` are both denied: "denied because Claude Code is running in don't ask mode". `tool.check` still answers `ask` there, so it does not foretell the denial |
| The sandbox on, in WSL | none of the mod's own calls is refused: `$.process.run`, `$.process.spawn` and `$.fs.write` wrote outside the project and reached the network, where the model's own `Bash` was stopped. Called with `sandbox: true`, a write outside fails |
| The sandbox on, on Windows | the session starts with a warning that commands run without it. A plain call works, and one with `sandbox: true` is rejected, as it is wherever the sandbox is off. With `failIfUnavailable` the session does not start |
| A desktop session in WSL | not drivable: it was not tried, since the documentation says that a mod's hooks do not run there, "because plugins aren't available in WSL sessions" ([Where mods run](https://code.claude.com/docs/en/plugins/mods/overview)) |
| A desktop session over SSH | not drivable: it was not tried, since the same page says that the hooks of a mod installed only on the computer do not run there, "because Desktop doesn't copy its hooks to the remote machine" |

**With the sandbox on, in an agent's tree**, in WSL with the stand-in:

| What runs, and where | Exit code |
| --- | --- |
| The mod's call with `sandbox: true` writes a file and a small `node_modules/` into a tree under `.claude/worktrees/` | 0 |
| The same in a tree outside the session's folder | 2, "Read-only file system"; 0 once `sandbox.filesystem.allowWrite` names that folder |
| The mod's call with `sandbox: true` runs `git add` and `git commit` in a tree just made, inside the handler of `vcs.isolate` | 128: `index.lock` lies in the main checkout's `.git`, which is read-only there |
| The same, once the agent has ended | 0, in 3 of 3 |
| The agent's own `git add <file>` and `git commit` | 0 |
| The agent's own `git add -A` | 128, ".mcp.json: can only add regular files, symbolic links or git-directories" |
| The same with `/.mcp.json` in `.git/info/exclude`, or with `sandbox.excludedCommands: ["git add *"]` | 0, tried in a tree the mod made |

### D87

| Call | Result |
| --- | --- |
| `$.tool.call({ tool: 'TaskStop', task_id })` | stops the agent |
| `$.agent.call({ tool: 'TaskStop', input: { task_id } })` | stops the agent |
| Ending the `signal` given to `$.agent.call` on `Agent` | stops an agent the mod itself started in the foreground |
| `$.turn.abort({ turnId })` with the agent's turn | rejected, "is not the running turn"; the agent goes on |
| Holding back the agent's next request at `turn.step` | ends it only once its running command has finished |

- **During a running turn** of a headless session a typed command is held until that turn ends, also with
  `immediate: true`. So a stop typed while the main conversation is busy with a foreground agent comes too
  late there. In a terminal a page is held in the same way, and a command registered with `immediate: true` is not
  (below). In the desktop app the typed page stood under the running turn as "Runs after this turn". It stopped the agent in
  the background 5 seconds after the turn's command had run to its end (2.1.358).
- **A stopped agent starts again** when it is sent a message, by way of `agent.spawn` with `e.resume`.
- It drew no prompt in `default`, `dontAsk` and `bypassPermissions`; the other modes were not tried.

**A stop typed in a terminal**, with the stand-in. Seconds after Enter until the hook ran, Windows first and WSL second.
The turn ran three shell commands and ended after about 27 seconds; one that waits for an agent in the foreground was
not tried:

| What is typed | During the main turn | While the main conversation is idle, an agent in the background |
| --- | --- | --- |
| a command page that a `command.run` hook answers | 27.11 and 26.67, when the turn had ended | 0.02 and 0.02 |
| a command registered with `immediate: true` | 0.01 and 0.02 | 0.02 and 0.02 |
| a command registered without it | 27.14 and 26.73 | 0.01 and 0.02 |

So at the end of a tool call nothing that was typed runs yet: two of them passed while the page was held. The
documentation says the same: "Claude Code holds them until the turn ends"
([When Claude Code sends what you queued](https://code.claude.com/docs/en/interactive-mode)).

**The page and `Esc`.** Seconds after `Esc`, pressed while a shell command of the main turn ran, Windows first and WSL
second. Each line reads the same beside a background agent, to 0.03 seconds:

| Order | The turn ends, as `aborted` | The page's hook runs |
| --- | --- | --- |
| the page, `Esc` 3 seconds later | 0.09 and 0.08 | 0.11 and 0.10 |
| `Esc`, then the page, with Enter at 2.81 | 0.08 and 0.07 | 2.82 and 2.83 |

`Esc` stops no background agent. In 6 of 6 sessions it worked to its end, 17 to 22 seconds later, and its notice started
a new turn.

### D88

| | Windows | WSL |
| --- | --- | --- |
| Claude Code's worktree: the file `.worktreeinclude` names | there, before the command began | the same |
| Claude Code's worktree: an ignored file it does not name | absent | absent |
| A tree the mod made: the file `.worktreeinclude` names | absent | absent |
| A command of 5 seconds: its end, the first turn's start (ms since 1970) | 1797585667819, 1797585667841 | 1797585879169, 1797585879184 |
| The same in a tree the mod made | 1797585677685, 1797585677852 | 1797585885602, 1797585885636 |
| A command of 75 seconds, two agents at once | 1797585757323, 1797585757341; 1797585757343, 1797585757384 | 1797585962654, 1797585962700; 1797585962654, 1797585962719 |

- `$.process.run` needs a `timeoutMs` for a command this long: its default is 30 seconds, and the most it takes
  is ten minutes.
- A file the command leaves behind that git does not ignore counts as a change, so the worktree of an agent
  that did nothing is kept.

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

**What the Bash tool does with the slow search by itself.** Its own limit is 120 seconds by default, and it does not end
the search there: "Command did not complete within its 120s timeout and was moved to the background ... If it is still
running after 10m in the background, it will be stopped".

**A search stopped by `TaskStop`**, with no `timeout` in front of it. The search was a `grep` over a large folder, and
the call's own limit 5 seconds:

- **How it is told.** The result holds `timedOutAfterMs: 5000` and the task's id in `backgroundTaskId`. Both names stand
  in every result of the tool and have no value where the command ended in time, so the values are tested. The
  `PowerShell` tool gives the same two (Windows).
- **The stop** took 9 to 16 ms on Windows and 4 to 8 ms in WSL, for an agent's own search too. No process of the search
  was left at the next look, 0.5 to 0.8 seconds later on Windows and 0.05 seconds later in WSL, with a pipe too. In
  WSL the search was Claude Code's own program acting as `grep`, which a `timeout` in front cannot reach.
- **What the model reads.** With a line only added, it reads first "It is running now: do not start a second copy" and
  then the line. With `timedOutAfterMs`, `backgroundTaskId` and `backgroundOutputPath` taken out of the result and the
  line put into `stderr`, it reads the line alone. `stdout` keeps what was printed before the limit. What a real model
  makes of it was not tried.
- **An agent** also gets a notice that its task was stopped by the main session; the main conversation gets none.
- **With background tasks switched off** (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`) there is no id: Claude Code ends the
  command itself, with exit code 143, and no process is left (Windows).

**Why no `timeout` is put in front of a search:**

- **In WSL** Claude Code's shell holds `grep`, `find` and `rg` as functions. `grep -rl` listed 3 files, and
  6 once rewritten, with ignored files and `.git` among them; `find` gave the same files either way.
  `type -t <program>` says whether the shell holds a program file.
- **On the hosted macOS runner** there is no `timeout`: `command -v timeout` exits 1
  ([the run](https://github.com/felzab/orchestra/actions/runs/50266777132)), so nothing can be put in front of a
  search there. The stop by `TaskStop` needs no such program, and was not tried on macOS.
- **Elsewhere too** it can do harm: a `find` with `-exec` or `-delete` is stopped halfway through its work.

**The six kinds**, the same on both sides:

| Kind | Refused | The near miss that ran |
| --- | --- | --- |
| 1 | `python`; `python -` with an empty heredoc | the same heredoc with one `print` |
| 2 | 101 lines | 100 lines |
| 3 | in double quotes; in an unquoted heredoc | in single quotes |
| 4 | `git add -p`; `git rebase -i HEAD~1` | `GIT_SEQUENCE_EDITOR=true git rebase -i HEAD~1` |
| 5 | `printenv`; `env \| sort`; in PowerShell `Get-ChildItem env:` (Windows) | `printenv <one name>`; `Get-ChildItem . -Name` |
| 6 | `git reset --hard HEAD~1`; `git clean -fd`; `git push --force origin main` | `git reset --soft HEAD && git push origin main` |

**What they do with no handler:**

- **Kind 1.** A bare `python` hangs on Windows. In WSL `python3` ends at once, and so does `node` on Windows.
- **Kind 2.** Nothing is cut short. 1,000 lines arrived whole in WSL, and 300 lines and 30,000 bytes on
  Windows, where a command of 30,960 bytes is refused by Claude Code with the advice to use a script file.
  The changelog names the repair at 2.1.335 to 2.1.337.
- **Kind 4.** None of the five commands tried waits. Four end at once and change nothing; `git rebase -i`
  reports success although nobody edited the list.
- **Two harmless commands are refused as well** by the rules as they were tried: `git stash show -p` and
  `git clean -n`.

**What orchestra builds from this.** It refuses four of the six: kinds 2 and 4 are not built, since the reason
for each did not hold. Kind 1 is refused on Windows alone, for Python and for `cat` with neither a file nor an
input, and `git clean -n` runs. The rewrite is not built: a search runs as it was typed, and past its limit it is
stopped with `TaskStop`. An `rg` that reads a pipe and a `find` that works on its files get no limit.

**The working folder.** The event holds `command`, `description`, `tool`, `tool_use_id` and, in an agent,
`agentId`, and no working folder. `$.session.cwd()` in the handler gives it, in an agent its own worktree. It is not the
project's folder once a command has moved the shell
([The session's folder and the working folder](#what-was-tried-beside-the-drives)).

## Withdrawn drives

| Drive | What it would have tried | Why it is withdrawn |
| --- | --- | --- |
| D37 | A published page's own store | Withdrawn: orchestra does not use that store |
| D62 | A plan and its build in one conversation, with a compaction between them | Withdrawn: a build begins in a clean conversation, which D70 to D73 try |
| D86 | The event `pull_request.closed` with `outcome: "merged"`, at `session.receive` in a session that subscribed to the pull request | Withdrawn: orchestra asks `gh` for the pull request at a start and where it clears up after a session |
| D89 | The next session in the desktop app, opened by the app's `start_session` on the person's yes | Withdrawn: the person opens it, so nothing of orchestra's calls `start_session`, which no page describes |
| D90 | The same with the phone attached over Remote Control | Withdrawn with D89: from the phone the person opens the next session by Remote Control's own route |

No other number between D1 and D91 that is missing from the table of the drives was ever given to one.

## Documented ways come first

What 1.0 builds on is chosen in this order:

1. A way that Claude Code's documentation describes.
2. A way that its type declarations alone describe. Anthropic publishes them, and the mods reference points to them. They
   hold no promise that a name stays.
3. Anything else only where no way of the first two kinds serves. It then stands in this table, with the reason, who
   notices when Claude Code changes it, and what happens then.

| What is kept | Why | Who notices a change | What happens then |
| --- | --- | --- | --- |
| The compaction window set in a running session ([D83](#d83)) | It writes no file of the person's. The call and the variable are documented, the effect in a running session is not | The program, which reads back the size in force | Compaction comes at the usual size: a cost and no fault |
| Knowing by the tool `mcp__claude-artifacts__publish_files` that a page can be published ([D36](#d36)) | No other sign exists | The person: before the work begins, orchestra says where pages are not available | The file on the computer is used |
| Mods in a `claude -p` run ([D79](#d79)) | The documentation announces that a bare run, in which no mod loads, will be the default, and names no flag against it | The first step of both workflows that drive Claude Code, at once | No driven run starts until it is repaired |
| Which surfaces draw the `preview` of an option in the ask tool ([D40](#d40)) | Pictures side by side in the desktop app | The session: the question comes back as an error | The question is put again without it |
| A timer that fires after the machine slept (D74) | Nothing else begins a session at a reset of the weekly limit | The person | They type `/orchestra:start`. Nobody tries the timer after a sleep before the release |
| The installed Edge, its folder and its flags ([D25](#d25)) | Pages are rendered on a machine without another browser | The test that renders a page, which also asserts that the browser's profile holds no account | Orchestra says once that it cannot render |
| Tools offered by name without a new prompt cache ([D15](#d15)) | Nothing of orchestra's stands in a plain chat | Nobody | A cost of up to 37,889 tokens once a session |
| Sending the answers from a published page with `sendToClaude`, where `canSendToClaude()` says that it can, and the frame they arrive in ([D38](#d38)) | One tap brings the answers into the conversation, also from the phone. Only the page tools' own description names the two calls, and nothing describes the frame | The page, where the call is missing, refuses or answers anything but `available`; the person, where the page says "Sent" and no reply comes; the session, where the frame has changed | The button copies the answers, and the person pastes them into the conversation. Where the frame has changed, the message reaches the session as it came, which records the answers from there |
| The fence that reads a shell command's text | Windows has no sandbox | The program, which at each agent's report compares what changed with what the agent was given | A stray write is named and not stopped |
| Giving the project's hooks back to a Git that a mod starts, by `-c core.hooksPath=<folder>` ([Git as a mod starts it](#what-was-tried-beside-the-drives)) | The declarations say only that this Git runs with the hooks off. Claude Code does it with `core.hooksPath` too, and the later value wins | Nobody by itself. Seen again at a release by that trial, with a `pre-merge-commit` that refuses | Switched off by another way, the hooks stay off: a commit or a landing passes them over, and Git ends with 0 |
| `log.showsignature=false`, which Claude Code passes to a Git that a mod starts ([Git as a mod starts it](#what-was-tried-beside-the-drives)) | Orchestra reads commits from `git log` with a format of its own, and gives no switch against signatures | Nobody by itself. Seen again at a release by that trial: `git log` with `log.showSignature=true` in the person's settings | For a person with that setting, Git prints a line on the signature before a commit, and `land` and `undo` read it as part of their list |
| The words `failed to start` and `aborted: still running after` in what `$.process.run` rejects with ([The words of a call that fails](#what-was-tried-beside-the-drives)) | The declarations say that it rejects in both cases, and name nothing that tells the two apart | The person, at once: orchestra names a fault. The mod's tests write these words themselves and stay green. Seen again at a release by that trial | A missing Git is told as a fault, without the command that installs it. A hook that runs too long is told as a broken call, and not as a late one |
| The reason on Claude Code's lock of an agent's worktree, `claude agent agent-<agentId> (pid <number>)` ([D24](#d24)) | The documentation names the lock and not its words. They tell it from a lock the person set, which orchestra never opens | The person: orchestra names the copy as locked, with the lock's words. Seen again at a release by D24, with `git worktree list --porcelain` while an agent runs | The copy of an agent that was killed stays until somebody unlocks it, and nothing is lost |

## The surfaces orchestra uses

Every part of Claude Code that 1.0 builds on. The link's text is the heading to look under, or the
name to search for in the type declarations. The release is the first one the documentation or
the changelog names for that surface; an empty cell means that neither names one. The drive is the
one that tries it. A name there in place of a number stands under
[What was tried beside the drives](#what-was-tried-beside-the-drives), and "none" means that nothing on
this page tries it.

### Plugins and the command line

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| A mod, declared by `modules` in `hooks/hooks.json` | [Files](https://code.claude.com/docs/en/plugins/mods/reference) | 2.1.287 | D1, D4, D79 |
| `engines` in the manifest, which states the lowest release | [Fields](https://code.claude.com/docs/en/plugins/manifest-reference) | 2.1.323 | D5 |
| An install from a marketplace, and the copy it makes | [In-place and copied plugins](https://code.claude.com/docs/en/plugins/loading) | | D26, An installed plugin after its files have left the repository |
| `--plugin-dir` | [Flags that load a plugin for one session](https://code.claude.com/docs/en/plugins/cli-reference) | | D3 |
| `CLAUDE_CODE_PLUGIN_DIRS` | [Load plugins from an environment variable](https://code.claude.com/docs/en/plugins/create) | 2.1.280 | D3 |
| A plugin in a folder's `.claude/skills/`, and the order between plugins of one name | [Name conflicts](https://code.claude.com/docs/en/plugins/loading) | | D3 |
| `disable-model-invocation` on a command page | [Control who invokes a skill](https://code.claude.com/docs/en/skills) | | D51, D52 |
| `claude plugin validate --strict`, and `--json` | [plugin validate](https://code.claude.com/docs/en/plugins/cli-reference) | 2.1.259 for `--json`, 2.1.289 for both manifests at one root, 2.1.326 for `modules` and `provides`, 2.1.328 for `hosts`; 2.1.347, as D5 saw it, for a `.ts` import outside `hooks/` | D4, D5, D51, The type check without a sign-in, Where a mod may hand on `$` |
| `claude plugin test` | [plugin test](https://code.claude.com/docs/en/plugins/cli-reference) | | D6, D7, A JSON file in a mod's test, What a mod's test can stand in for |
| `claude plugin eval` | [Command options](https://code.claude.com/docs/en/plugin-evals) | 2.1.269 | D50, An agent's tree inside an evaluation |
| `claude plugin details` | [plugin details](https://code.claude.com/docs/en/plugins/cli-reference) | 2.1.139 | D52 |
| Automatic updates of a plugin from a marketplace, and `autoUpdate` in the settings and in `known_marketplaces.json`, by which orchestra tells whether they are on | [Which marketplaces and plugins auto-update](https://code.claude.com/docs/en/plugins/loading) | 2.0.70 for the switch of one marketplace | none |
| `allowManagedModsOnly` and `disableAllHooks`, which stop the mod | [Choose how much to allow](https://code.claude.com/docs/en/plugins/mods/admin) | 1.0.68 for `disableAllHooks` | none |
| `claude plugin tag --dry-run` | [plugin tag](https://code.claude.com/docs/en/plugins/cli-reference) | 2.1.118 | none |
| A headless run, `claude -p`, and a bare one, `--bare` | [Start faster with bare mode](https://code.claude.com/docs/en/headless) | 2.1.81 for `--bare` | D6, D33, D79, Agents at work when a headless run ends |
| The `exitCode` of a mod's command | [Set the exit code of a non-interactive run](https://code.claude.com/docs/en/plugins/mods/api) | | D18 |
| `--permission-prompt-tool` | [CLI flags](https://code.claude.com/docs/en/cli-reference) | | D78 |
| `--permission-prompts none`, which removes the ask tool | [Turn off permission prompts in unattended runs](https://code.claude.com/docs/en/headless) | 2.1.259 | none |
| `canUseTool` of the Agent SDK | [Handle clarifying questions](https://code.claude.com/docs/en/agent-sdk/user-input) | 1.0.59 | D78 |
| `claude setup-token` and `CLAUDE_CODE_OAUTH_TOKEN` | [Generate a long-lived token](https://code.claude.com/docs/en/authentication) | | D33, D80 |
| `/login`, and `claude auth status` | [Log in to Claude Code](https://code.claude.com/docs/en/authentication) | 2.1.41 for `claude auth status` | D13, The account named in WSL |
| `/doctor prompt-audit` | [Check your setup with `/doctor`](https://code.claude.com/docs/en/skills) | 2.1.283 | D53 |
| `/claude-api harness-audit` | [Work on Claude API projects](https://code.claude.com/docs/en/skills) | 2.1.335 | none |
| The folder of a session's transcripts under `projects/` | [Where transcripts are stored](https://code.claude.com/docs/en/sessions) | | D79 |
| `--no-session-persistence`, for a run whose transcript nobody reads | [CLI flags](https://code.claude.com/docs/en/cli-reference) | | `claude purge` for one folder |

### Events a mod handles

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| `tool.call` | [Guard or change a tool call](https://code.claude.com/docs/en/plugins/mods/events) | | D8, D11, D20, D91, The mod's own dialog and its own handler |
| `tool.check` and `isReadOnly` | [Check whether a tool call is read-only](https://code.claude.com/docs/en/plugins/mods/events) | 2.1.304 for `isReadOnly` | D9, D41, D60, A tree by `cwd` alone, A tree brought to a commit by its agent, Reads of the main conversation outside the project, A permission prompt of the main conversation refused, Who decides an `ask` in each mode |
| `tool.offer` | [Send a changed tool list](https://code.claude.com/docs/en/plugins/mods/reference) | 2.1.331 | D15 |
| `agent.offer` | [`'agent.offer'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D15 |
| `agent.spawn` | [Subagent starts](https://code.claude.com/docs/en/plugins/mods/reference) | 2.1.299 for an agent that is continued | D9, D10, D20, D34 |
| `agent.report` | [`'agent.report'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D29, An agent's end held back, One of two ends held back |
| `turn.step` | [Follow a turn](https://code.claude.com/docs/en/plugins/mods/events) | | D8 |
| `prompt.submit`, which comes before a turn's first request | [`'prompt.submit'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | The first request of a turn, A person's message replaced, The frame around a paste, A line beside a prompt, A message sent while a turn runs |
| `turn.start`, at which the text an agent was given is compared | [`'turn.start'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.299 for a subagent's turn | D20, D29, The first request of a turn |
| `turn.complete` | [Follow a turn](https://code.claude.com/docs/en/plugins/mods/events) | | D12 |
| `prompt.attachment`, by which Claude Code's reminder after silent steps is left out | [`'prompt.attachment'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | Claude Code's reminder after silent steps left out |
| `prompt.context`, whose block `userEmail` names the signed-in account | [`'prompt.context'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | The signed-in account |
| `settings.read`, by which a mod gives `worktree.baseRef` with no settings file | [Change one setting from a `settings.read` hook](https://code.claude.com/docs/en/plugins/mods/events) | 2.1.304 for Claude Code's own read | A worktree Claude Code makes for an agent |
| `command.run`, which answers a mod's command | [Add a command](https://code.claude.com/docs/en/plugins/mods/api) | | D6, D18, D82, A typed stop, How long a handler may run, A command whose handler fails, A line beside a prompt |
| `session.start` | [`'session.start'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D29, A change of conversation |
| `session.end` | [`'session.end'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D12, D70, Two writes at a session's end, How long a handler may run, The conversation before a clear |
| `session.compact`, at which the pages to read again are named | [`'session.compact'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D2 |
| `session.measure` | [`'session.measure'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D13, D74 |
| `mcp.connect`, which gives the name the person chose for a server | [`'mcp.connect'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D19 |
| `vcs.isolate`, `vcs.status` and `vcs.release` | [`'vcs.isolate'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D77, A worktree Claude Code makes for an agent, A writer continued after a restart, What makes Claude Code see new git |
| `state.set`, and `$.state.get` for the permission mode | [`'state.set'`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.333 for the permission mode | D61, The permission mode, the sandbox and the compaction variable |
| `classic.PermissionRequest`, which comes right before a person is asked | [PermissionRequest decision control](https://code.claude.com/docs/en/hooks) | 2.0.45 | Who decides an `ask` in each mode, The event right before a person is asked |
| `classic.UserPromptSubmit`, with `session_title` and `sessionTitle` | [UserPromptSubmit decision control](https://code.claude.com/docs/en/hooks) | 2.1.94 for `sessionTitle` | D75 |
| `custom-title.json` beside a conversation's transcript, and the transcript's rows `user` and `custom-title` | no page describes either; where one cannot be read so, a title counts as the person's | | D75 |
| The built-in guard, which passes over some of these | [Know which hooks of a user's mod don't run](https://code.claude.com/docs/en/plugins/mods/admin) | | D2 |

### Calls a mod makes

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| `$.tool.register` | [Add a tool](https://code.claude.com/docs/en/plugins/mods/api) | | D1, D14, D45, D82, A mod's tools without built-in ones |
| `$.tool.call`, by which a mod calls `TaskStop` | [`tool: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.321 | D87, A search stopped after its own limit |
| `$.tool.check`, which says whether a path is denied | [`tool: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.326 | D9, The permission question inside `vcs.isolate` |
| `$.tool.list` | [`tool: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D36 |
| `$.command.run` | [`command: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D71, D73, D75, First turn after a clear |
| `$.prompt.submit` | [Start a turn from a background job](https://code.claude.com/docs/en/plugins/mods/api) | | D70, D74, A turn while a dialog is open |
| `$.fs`: `read`, `write`, `list`, `stat` and `exists` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | D21, D22, D23 |
| `$.fs`: `rename`, `copy` and `remove` | [`fs: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.333 | D21, D22, D81 |
| `$.state`, for the program's own values that have to outlast a reload of the mod | [Keep state](https://code.claude.com/docs/en/plugins/mods/interface) | 2.1.292 | State kept over a reload |
| `$.process` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | D17, D32 |
| `$.mcp.call` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | D19 |
| `$.settings.read` | [Read all settings, one source, or one key](https://code.claude.com/docs/en/plugins/mods/api) | 2.1.304 for one key | D9, The permission mode, the sandbox and the compaction variable |
| `$.env.set` of `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, which sets the compaction window of a running session | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) for the call, [Set the auto-compact window](https://code.claude.com/docs/en/model-config) for the variable | 2.1.292, and 2.1.301 for its answer | D83 |
| `$.clock` | [Run work in the background](https://code.claude.com/docs/en/plugins/mods/api) | | D74 |
| `$.ui.ask` | [Hold a tool call until the user decides](https://code.claude.com/docs/en/plugins/mods/events) | | D32, D78, The program's own dialog from a typed command, The mod's own dialog and its own handler, A turn while a dialog is open, A push held by a dialog |
| `$.ui.invalidate` | [Send a changed tool list](https://code.claude.com/docs/en/plugins/mods/reference) | 2.1.299 | D15, First turn after a clear |
| `$.ui.notify` | [`ui: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.295 | D32 |
| `$.session.usage` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | D13 |
| `$.session.turns`, which tells whether another turn has begun | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | What `$.session.turns()` counts |
| `$.session.version` | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D29 |
| `$.session.id` | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | What a mod learns of its session |
| `$.session.root`, the project's folder | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | The session's folder and the working folder |
| `$.session.cwd`, the shell's folder | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | D91, The session's folder and the working folder |
| `$.session.info`, whose `platform` names the system and whose `scratchpadDir` is the session's scratchpad folder | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | What a mod learns of its session |
| `$.session.surfaces()`, for the words on automatic updates and on notifications to the phone | [`surfaces`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | none |
| `$.session.redact`, which masks the secrets in a text | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | Masking the secrets in a text |
| `$.session.load` | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | 2.1.333 | D70, D71 |
| `$.session.send` | [Send and receive messages between sessions](https://code.claude.com/docs/en/plugins/mods/api) | | D29 |
| `$.session.messages` with an `agentId`, for what an agent's own `mktemp` printed | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | none |
| `$.session.append`, whose `user` row the model reads and the person does not see | [`session: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | The first request of a turn |
| `$.ui.log`, a dim line of the conversation that the model is never sent | [Show something without starting a turn](https://code.claude.com/docs/en/plugins/mods/api) | | The first request of a turn |
| `$.agent.list` | [Send and receive messages between sessions](https://code.claude.com/docs/en/plugins/mods/api) | | What a mod learns of its session |
| `$.plugin.root`, the folder the plugin was loaded from | [`plugin: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | What a mod learns of its session |
| `$.env.get` | [Reach files, processes, and the network](https://code.claude.com/docs/en/plugins/mods/api) | | The permission mode, the sandbox and the compaction variable, What a mod learns of its session |
| `$.vcs.detect`, whose `defaultBranch` is the branch the remote works on | [`vcs: {`](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) | | What a mod learns of its session, What makes Claude Code see new git |

The trials name these too, and 1.0 does not build on them: `claude purge`; `$.store`, and `ifVersion` on a write
([D21](#d21)); `timeout` in front of a command ([D91](#d91)); a plugin's options, with `$.config.set`, `/config` and
`claude plugin configure` ([D35](#d35)); `$.session.identity` ([D13](#d13)); `$.session.compact` ([D73](#d73));
`session.receive` ([D86](#withdrawn-drives)); and the desktop app's `set_session_title` and `get_session`, which no page
describes, since a title set by `sessionTitle` shows in the app ([D75](#d75)).

### Agents, worktrees, settings and permissions

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| A plugin's agent definitions, with `model`, `effort` and `tools` | [Frontmatter fields in plugin agents](https://code.claude.com/docs/en/plugins/components) | 2.1.78 for `effort` | D14, D34, One tool in an agent's list |
| `isolation: "worktree"` on the `Agent` call | [Isolate subagents with worktrees](https://code.claude.com/docs/en/worktrees) | 2.1.49 | D24, D77, D84 |
| `model` and `effort` on the `Agent` call | [Choose an effort level](https://code.claude.com/docs/en/sub-agents) | 2.1.72 for `model`, 2.1.292 for `effort` | D8, D20, D34 |
| Subagents in the background and in the foreground | [Run subagents in foreground or background](https://code.claude.com/docs/en/sub-agents) | 2.0.60 for the background | D45 |
| `SendMessage` to an agent, which continues it | [Resume subagents](https://code.claude.com/docs/en/sub-agents) | 2.1.77 | D10 |
| Stopping a running subagent, by a mod's call or by the `TaskStop` tool | [Tools reference](https://code.claude.com/docs/en/tools-reference) | | D87 |
| `Esc`, which ends the running turn, so that a page typed during it runs | [Keyboard shortcuts](https://code.claude.com/docs/en/interactive-mode) | | A typed stop with `Esc` |
| `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` | [Concurrent subagent limit](https://code.claude.com/docs/en/sub-agents) | 2.1.217 | D27 |
| A subagent's own compaction | [Auto-compaction](https://code.claude.com/docs/en/sub-agents) | | D16 |
| `worktree.baseRef` | [Choose the base branch](https://code.claude.com/docs/en/worktrees) | 2.1.133, and 2.1.154 for a linked worktree | D24, D84, A worktree Claude Code makes for an agent |
| `.worktreeinclude` | [Copy gitignored files into worktrees](https://code.claude.com/docs/en/worktrees) | | D88 |
| The refusal of a write to the main checkout | [How Claude Code enforces isolation](https://code.claude.com/docs/en/worktrees) | | D84 |
| `.claude/settings.local.json` | [Settings files and who they affect](https://code.claude.com/docs/en/settings) | | D24, D83 |
| `autoCompactWindow` | [`autoCompactWindow`](https://code.claude.com/docs/en/settings-reference) | | D83 |
| Deny rules on paths | [How path patterns match](https://code.claude.com/docs/en/permissions) | | D9 |
| Deny rules on shell commands | [Wildcard patterns](https://code.claude.com/docs/en/permissions) | | D80, D91 |
| The permission modes | [Available modes](https://code.claude.com/docs/en/permission-modes) | | D14, D60, D61, D85 |
| The sandbox | [Commands that Bash sandboxing covers](https://code.claude.com/docs/en/sandboxing) | | D85, A sandboxed command in an agent's tree, An agent's own commit in the sandbox |
| The session's scratchpad folder, `scratchpad_dir` | [Common input fields](https://code.claude.com/docs/en/hooks) | 2.1.257 | D44 |
| The model aliases | [Model aliases](https://code.claude.com/docs/en/model-config) | | D30, D34 |
| `ANTHROPIC_DEFAULT_SONNET_MODEL`, which says what `sonnet` names | [Environment variables](https://code.claude.com/docs/en/model-config) | 1.0.88 | none |
| `ANTHROPIC_DEFAULT_OPUS_MODEL`, which says what `opus` names | [Environment variables](https://code.claude.com/docs/en/model-config) | | none |

### Tools, pages and apps

| Surface | Documentation | Release | Drive |
| --- | --- | --- | --- |
| The `Bash` tool and its time limit, with `timedOutAfterMs` and `backgroundTaskId` in its result | [Timeout and output limits](https://code.claude.com/docs/en/tools-reference) for the limit, [Bash](https://code.claude.com/docs/en/agent-sdk/typescript) for the result | | D91, A search stopped after its own limit |
| The `PowerShell` tool | [PowerShell tool](https://code.claude.com/docs/en/tools-reference) | 2.1.84 | D41, D80, D91 |
| The `Edit`, `Write` and `NotebookEdit` tools | [Tools reference](https://code.claude.com/docs/en/tools-reference) | | D9 |
| `AskUserQuestion`, the ask tool | [AskUserQuestion tool behavior](https://code.claude.com/docs/en/tools-reference) | | D11, D46, D78, The fields of the ask tool's result, A dialog of the ask tool that is closed, The ask tool's own timeout, Five options or five questions, Agents beside an open dialog |
| The `preview` of an option in the ask tool | [Option previews (TypeScript)](https://code.claude.com/docs/en/agent-sdk/user-input) | | D40 |
| `SendUserFile` | [Tools reference](https://code.claude.com/docs/en/tools-reference) | | D39, D46 |
| `PushNotification` | [Tools reference](https://code.claude.com/docs/en/tools-reference) | 2.1.110 | D32, `PushNotification` at the permission check |
| A page published on the person's account | [Create an artifact](https://code.claude.com/docs/en/artifacts) | | D36, D42, D43 |
| The question before a page is published | [When Claude Code asks before publishing](https://code.claude.com/docs/en/artifacts) | | D44 |
| `sendToClaude` and `canSendToClaude`, of a page's `comments` capability | no page; the description the page tools give of themselves | | D38 |
| The desktop app's saved environments | [Set environment variables for local sessions](https://code.claude.com/docs/en/desktop) | | D3 |
| A desktop session in WSL | [Start a WSL session](https://code.claude.com/docs/en/desktop-wsl) | | D85 |
| A desktop session over SSH | [Connect to a remote machine and start a session](https://code.claude.com/docs/en/desktop-ssh) | | D85 |
| Remote Control, from the phone | [Start a new session from your phone or browser](https://code.claude.com/docs/en/remote-control) | 2.1.51 for `claude remote-control` | D3, D39, D72 |
| The editor extension | [Use Claude Code in VS Code](https://code.claude.com/docs/en/vs-code) | 2.0.0 | D3, D36, D71 |
| A cloud session, which orchestra does not serve | [Use Claude Code in the cloud](https://code.claude.com/docs/en/claude-code-on-the-web) | | D85 |
| `/clear`, and the name a session keeps after it | [Manage context within a session](https://code.claude.com/docs/en/sessions) | | D70, D72, D75 |
| `/resume`, where a cleared conversation stays | [Resume a session](https://code.claude.com/docs/en/sessions) | 1.0.27 | A change of conversation |

## The baseline

The wall time orchestra 0.5.3 adds to each tool call, taken by D28 on 2026-12-18 with Claude Code 2.1.352.
One fixed [scripted session](#the-scripted-session) is run with the plugin on and off alternately, in one
go. The same measure is taken on 1.0 before its release, so that the two can be compared. The
stand-in took the model's place, so the figures hold no model time.

0.5.3 does more where one of its own sessions is open in the folder, since its hook then reads that
session's state. So the scripted session was run in both cases. Each figure of a pair is the mean time of
a call over the 50 calls of one run, and every time is in milliseconds.

| Where | 0.5.3's own session | Each of five pairs: plugin off, plugin on | Added to each call: median (lowest to highest) | On divided by off: median (lowest to highest) |
| --- | --- | --- | --- | --- |
| Windows | none open | 80.5, 137.5; 79.9, 134.6; 83.2, 136.8; 82.7, 133.8; 77.1, 136.7 | 54.8 (51.1 to 59.6) | 1.69 (1.62 to 1.77) |
| Windows | open | 79.1, 176.4; 80.3, 180.8; 80.1, 176.9; 79.1, 176.5; 77.3, 182.4 | 97.4 (96.7 to 105.1) | 2.23 (2.21 to 2.36) |
| WSL | none open | 54.1, 67.9; 56.7, 69.9; 58.1, 71.3; 52.9, 78.3; 57.3, 71.4 | 13.8 (13.2 to 25.4) | 1.25 (1.23 to 1.48) |
| WSL | open | 57.3, 95.6; 58.5, 98.4; 59.3, 96.5; 59.0, 98.6; 60.9, 96.4 | 38.2 (35.6 to 39.9) | 1.67 (1.58 to 1.68) |

The same by the kind of call, as the time added to one call of that kind, median (lowest to highest):

| Call | Windows, none open | Windows, open | WSL, none open | WSL, open |
| --- | --- | --- | --- | --- |
| Read | 1.0 (0.1 to 4.5) | 1.2 (0.2 to 3.9) | 0.8 (0.0 to 1.1) | 1.2 (0.8 to 2.0) |
| Edit | 142.1 (136.3 to 150.0) | 248.2 (239.0 to 251.6) | 28.2 (23.5 to 52.3) | 93.6 (72.8 to 107.6) |
| Write | 126.7 (110.1 to 137.5) | 236.2 (234.1 to 258.0) | 43.1 (36.2 to 67.5) | 94.7 (81.4 to 110.6) |
| Bash that only reads | 4.2 (-0.3 to 5.6) | 2.7 (-2.0 to 7.5) | -0.7 (-1.8 to 4.1) | 0.7 (-1.2 to 5.4) |
| Bash that writes | 2.4 (-1.0 to 5.8) | 3.8 (2.0 to 11.3) | -0.7 (-4.0 to 2.4) | 1.5 (0.0 to 7.8) |

**Where the cost lies.** On Edit and Write, the only two of these tools that a hook of 0.5.3 answers. Read
and Bash gain next to nothing: between -0.7 and 4.2 ms by the median, with no hook of 0.5.3 behind it. The
mean over all calls therefore depends on the mix of calls, here 20 Edit and Write calls in 50, and a session
that edits more pays more for each call. So 1.0 is compared by the kind of call as well as by the mean.

**Outside the calls.** The plugin also adds time once in each run, by the median: 84 to 310 ms from the
program's start to its first request, and 44 to 267 ms from the last answer to the program's end.

**The machine.** One Windows 11 machine and its own WSL, one after the other, between 13:05 and 13:11. It was
not quite idle: one or two other agents were reading files, and one git commit was made at 13:07:22, during
the Windows runs with a session open.

**Not measured.** The other tools 0.5.3's hooks answer, which are Agent, SendMessage, NotebookEdit, the ask
tool, ExitPlanMode and SubagentHandback; calls inside an agent; the desktop app and a terminal somebody types
in; and an orchestra session that already holds many agents' records, since the one opened here was new.

### The scripted session

[`checks/baseline/speed.py`](../checks/baseline/speed.py) runs all of it and prints each pair, the medians and
the spread. It needs Python 3.11 or newer and git, and no account. The new folder must not exist yet and must lie
outside every checkout. The program is given by its full path where `claude` is not on the path, as on a computer
with the desktop app alone. Orchestra 0.5.3 is a clone at its release, `be80a65`:

```text
python checks/baseline/speed.py <claude program> <plugin folder> <new folder> --pairs 5
python checks/baseline/speed.py <claude program> <plugin folder> <another new folder> --pairs 5 --open
```

1. Each run gets a new git repository with one committed file, `notes.txt`, of 100 lines from `line 00.` to
   `line 99.`, on a branch `work` cut from `main`. With `--open` the script also opens a session of 0.5.3 there,
   for the runs with the plugin off too, so that both sides work in the same kind of folder.
2. It starts `claude -p "Run the script."`, with `--plugin-dir <plugin folder>` in the runs with the plugin on.
   `Read`, `Edit`, `Write` and `Bash` are allowed beforehand, in accept-edits mode, so nothing asks. The
   configuration, data and cache folders are the measurement's own, the API's address is the stand-in's, and the key
   is made up.
3. The stand-in asks for one call at a time, in ten rounds of five: Read `notes.txt`; Edit the round's line in it;
   Write a new file of 20 lines; Bash `git status --short`; Bash `echo <round> >> log.txt`. Then it answers "done".
4. A call's time runs from the end of the answer that asks for it to the arrival of the request that carries its
   result. So it holds the tool, its hooks and Claude Code's own work.
5. The runs go on, off, on, off. The first pair fills the caches and is not counted.

Each run also leaves a folder named after its session in the system's temporary folder, under `claude/`.

The script exits 1 where a call failed, where a request was missing, or where Claude Code's own list of loaded
plugins does not name `orchestra` in a run with the plugin on, or names it in one with the plugin off.

**On 1.0** the first command needs no change as long as the plugin is still named `orchestra`, which was not tried.
`--open` opens the session through 0.5.3's Python program, which 1.0 does not have, so those lines of `run()` are
replaced by 1.0's own way to open one, and the rest stays as it is.

### The cost of 1.0's fences

What orchestra 1.0's fences add to each tool call of one of its own agents, taken on 2026-12-22 at commit `f109ac2`
with Claude Code 2.1.354 on Windows and 2.1.352 in WSL. By the median a call takes 1.55 to 2.83 times as long with
them, and Edit and Write pay most of it.

One orchestra writer made the fifty calls of [the scripted session](#the-scripted-session) in its own worktree, since
all of what is measured here runs for an agent of orchestra's alone. The stand-in took the model's place. A run
"without the handlers" loads a copy of the plugin in which two registrations are taken out of `mod/index.ts`: the one
for `tool.check`, and the one for `tool.call` on Edit, Write, NotebookEdit, Read and Grep. They hold the fence around a
command, the fence around a change, the person's own rules for files, and the claim on a path that a writer changes.
Everything else of the plugin stays in on both sides. "One" deny rule is `Read(./secret.txt)` in the person's settings;
it names no file of the session.

Each figure of a pair is the mean time of a call over the fifty calls of one run, and every time is in milliseconds:

| Where | Deny rule | Each of eight pairs: without the handlers, with them | Added to each call: median (lowest to highest) | With divided by without: median (lowest to highest) |
| --- | --- | --- | --- | --- |
| Windows | none | 185.4, 273.2; 146.3, 260.4; 219.3, 474.5; 261.7, 219.2; 177.3, 263.8; 208.5, 335.9; 211.0, 287.6; 245.8, 429.4 | 100.9 (-42.5 to 255.2) | 1.55 (0.84 to 2.16) |
| Windows | one | 260.3, 584.7; 430.9, 866.4; 220.8, 458.6; 155.8, 358.2; 219.5, 334.7; 190.0, 414.0; 451.3, 884.3; 210.5, 436.9 | 232.1 (115.2 to 435.5) | 2.08 (1.52 to 2.30) |
| WSL | none | 63.4, 141.4; 66.3, 163.7; 61.9, 179.2; 65.0, 167.5; 74.5, 117.7; 63.2, 93.1; 75.5, 157.8; 80.4, 178.0 | 89.8 (29.9 to 117.3) | 2.22 (1.47 to 2.89) |
| WSL | one | 73.0, 235.5; 74.1, 234.5; 77.6, 207.0; 84.8, 227.9; 71.0, 197.7; 63.0, 266.2; 100.5, 288.1; 86.1, 212.7 | 151.8 (126.6 to 203.2) | 2.83 (2.47 to 4.23) |

The same by the kind of call, as the time added to one call of that kind, median (lowest to highest):

| Call | Windows, no rule | Windows, one rule | WSL, no rule | WSL, one rule |
| --- | --- | --- | --- | --- |
| Read | 5.5 (0.8 to 18.2) | 168.3 (101.5 to 245.3) | 23.8 (-6.0 to 38.5) | 104.9 (80.1 to 174.9) |
| Edit | 137.4 (52.4 to 236.5) | 325.5 (218.8 to 499.9) | 137.6 (54.4 to 160.8) | 255.6 (215.2 to 313.9) |
| Write | 157.9 (87.9 to 382.0) | 316.9 (264.3 to 899.8) | 190.0 (81.0 to 222.3) | 311.5 (253.7 to 435.6) |
| Bash that only reads | -24.1 (-122.2 to 74.8) | -9.5 (-78.9 to 28.1) | 16.9 (-14.2 to 26.7) | 6.9 (-24.3 to 33.4) |
| Bash that writes | 27.2 (-63.9 to 61.8) | 108.2 (-7.4 to 309.0) | 73.2 (25.8 to 108.6) | 63.9 (34.4 to 95.9) |

```text
python fencecost.py <copies> <new folder> --pair 0 1 2 3 4 5 6 7 8
```

Each pair is made once for each rule, and the order of its two runs turns from pair to pair. Pair 0 fills the caches and
is not counted. This script and the one below were made for these figures and do not lie in this repository.

**Where the cost lies.** In the handler for `tool.call`, before the call goes on. One run without a rule was timed step by
step, and by the median of its ten calls of each kind

- the fence around a change took 31 ms on Windows and 45 ms in WSL at an Edit, and 29 and 39 ms at a Write;
- the claim on the path took 20 and 33 ms at an Edit, and 52 and 68 ms at a Write;
- the person's rules took under 1 ms. With one rule they took 31 to 64 ms, twice at each call on a file, at `tool.check`
  and at `tool.call`, which is why a Read pays only then;
- the fence around a command took 28 ms on Windows and 41 ms in WSL where the command names a file it writes, and up to
  2 ms where it names none.

Each of these steps looks up how the disk spells a path, for which it lists the folders above it.

**The comparison at an agent's report**, which names what changed outside the agents' places, and the listing at the
agent's start that it is made with. The work held 5 agents' records, which is 25 files, or 100, which is 405:

| Where | Agents' records | The comparison, in each of five rounds | The comparison: median (lowest to highest) | The listing: median (lowest to highest) |
| --- | --- | --- | --- | --- |
| Windows | 5 | 85.0, 107.0, 118.0, 104.9, 207.7 | 107.0 (85.0 to 207.7) | 324.0 (284.1 to 1203.7) |
| Windows | 100 | 124.2, 172.3, 319.4, 161.6, 195.7 | 172.3 (124.2 to 319.4) | 428.3 (380.4 to 846.2) |
| WSL | 5 | 29.8, 44.8, 50.6, 24.9, 21.2 | 29.8 (21.2 to 50.6) | 71.5 (48.3 to 81.6) |
| WSL | 100 | 49.5, 68.4, 70.8, 49.1, 53.9 | 53.9 (49.1 to 70.8) | 87.6 (55.7 to 136.4) |

**A call of the coordinator's** in a live session gains 21.1 ms on Windows (8.0 to 664.9, nine of ten below 95.9) and
11.9 ms in WSL (8.4 to 43.8, nine of ten below 19.6), by the median of 200 calls, half of them commands and half changes
of a file: before each, orchestra reads two small files to see whether the conversation holds a session. These and the
comparison come from one command:

```text
python asks.py <copies> <new folder> --round 0 1 2 3 4 5
```

**The machine.** One Windows 11 machine and its own WSL, one after the other, between 17:26 and 18:18, each project six
folders below the root of the disk. Up to twelve other agents worked on it, and the processor once read 99 percent. So the
spread is wide, one pair on Windows was even faster with the handlers, and the times do not compare with those of 0.5.3
above, which come from the main conversation on a calmer machine. In WSL a Read without a rule gained 23.8 ms, of which the steps
that were timed account for about 2 ms; the rest is not explained.
