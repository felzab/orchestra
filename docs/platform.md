# What Claude Code really does

Orchestra builds on Claude Code. This page is for whoever changes orchestra: which parts of Claude Code it uses and
where they are documented, what it must not do, and what was seen of Claude Code where its documentation is silent. What
orchestra itself does, each file in `mod/` says at its top.

- **An entry** says what was seen, with which release and on which system, and in which files it is used: these break,
  or guard less, if the fact changes. Where no release stands, it was 2.1.352 on Windows and 2.1.346 in WSL.
- **A number**, such as D21, is the one its trial had. Other files name an entry by its number or by its title. Nothing
  rests any more on a number that is missing here.
- **The stand-in** is a local server that took the model's place with fixed answers. It proves nothing about a model.
- **The full record** of the trials, with each command and each measurement, is in Git's history, last whole in the
  commit a29a5675: `git show a29a5675:docs/platform.md`.

## Documented ways come first

What orchestra builds on is chosen in this order:

1. A way that Claude Code's documentation describes.
2. A way that its [type declarations][types] alone describe. Anthropic publishes them, and the mods reference points to
   them. They hold no promise that a name stays.
3. Anything else only where no way of the first two kinds serves. It then stands in this table, with the reason, who
   notices when Claude Code changes it, and what happens then.

| What is kept | Why | Who notices a change | What happens then |
| --- | --- | --- | --- |
| Knowing by one tool's name that a page can be published (D36) | No other sign exists | The person: orchestra says where pages are not available | The file on the computer is used |
| Mods in a `claude -p` run (D79) | A bare run, in which no mod loads, is announced as the default, and no flag is named against it | The first step of the workflow that drives Claude Code | No driven run starts until it is repaired |
| Which surfaces draw an option's `preview` (D40) | Drafts side by side in the desktop app | The session: the question comes back as an error | It is put again without it |
| That `$.clock.every` goes on once the machine has slept (D74) | In the desktop app nothing else goes on behind the five-hour limit | The person | They write a message |
| The installed Edge, its folder and its flags (D25) | The page's test runs on a machine without another browser | The daily run. That Edge signs a new profile in, or that the page reaches the network because a browser no longer knows a flag, nobody notices | The page's test fails |
| Tools offered by name without a new prompt cache (D15) | Nothing of orchestra's stands in a plain chat | Nobody | A cost of up to 37,889 tokens once a session |
| `sendToClaude` on a page, and the frame or the notice the answers arrive in (D38) | One tap brings the answers in, also from the phone. Only the page tools' own description names the call, and nothing the frame or the notice | The page, the person or the session | The button copies the answers, or the session records them from the message as it came |
| What the page tools answer a mod (D44) | Claude gets the link by one call, and nothing documents the answers' fields | The person: no link comes, with the tools' own words | The file on the computer is used |
| The words of a call that fails ([the entry](#the-words-of-a-call-that-fails)) | Nothing else tells a missing program from one that ran too long | The person, at once. The mod's tests write the words themselves and stay green | A missing Git, or a command that took too long, is told as a fault |

## The surfaces orchestra uses

A link's text is the heading to look under. The release a surface came with is left out: none that the documentation or
the changelog names is later than 2.1.347, the lowest that orchestra runs on.

### Plugins and the command line

| Surface | Documentation |
| --- | --- |
| A mod, declared by `modules` in `hooks/hooks.json` | [Files][reference] |
| `engines` in the manifest | [Fields][manifest] |
| An install from a marketplace, the copy it makes, and automatic updates by `autoUpdate` | [In-place and copied plugins][loading], [Which marketplaces and plugins auto-update][loading] |
| `--plugin-dir`, for one session | [Flags that load a plugin for one session][plugin-cli] |
| `disable-model-invocation` on a command page | [Control who invokes a skill][skills] |
| `claude plugin validate --strict` and `--json`, `claude plugin test`, `claude plugin tag` | [plugin validate, plugin test, plugin tag][plugin-cli] |
| `claude plugin eval` | [Command options][evals] |
| `disableAllHooks` and `allowManagedModsOnly`, which stop the mod, and the built-in guard (D2) | [Choose how much to allow, Know which hooks of a user's mod don't run][admin] |
| `claude -p`, a bare run, and `--permission-prompts none` | [Start faster with bare mode, Turn off permission prompts in unattended runs][headless] |
| The `exitCode` of a mod's command | [Set the exit code of a non-interactive run][api] |
| `claude auth status`, for the plan, and `claude -p /usage`, for usage credits | [Log in to Claude Code][auth], [Check your usage-credits spend][costs] |
| `--safe-mode`, `--no-session-persistence` | [CLI flags][cli] |

### Events a mod handles

| Surface | Documentation |
| --- | --- |
| `tool.call` | [Guard or change a tool call][events] |
| `tool.check` | [Approve or refuse a tool call before the user is asked][events] |
| `tool.offer` and `$.ui.invalidate` | [Send a changed tool list][reference] |
| `ui.render` of `AbovePrompt`, with a `Button` and its `onPress` | [Change what Claude Code already draws][interface] |
| `agent.spawn` | [Subagent starts][reference] |
| `turn.start` and `turn.complete` | [Follow a turn][events] |
| `prompt.submit` | [Rewrite or add to a prompt][events] |
| `command.run` | [Add a command][api] |
| `classic.PermissionRequest` and `classic.UserPromptSubmit`, with `session_title` | [PermissionRequest decision control, UserPromptSubmit input][hooks] |
| `agent.offer`, `agent.report`, `prompt.attachment`, `session.start`, `session.end`, `session.load`, `state.set`, `session.compact`, `session.measure` and `vcs.isolate` | [the declarations][types] alone, under each event's name |

### Calls a mod makes

| Surface | Documentation |
| --- | --- |
| `$.tool.register` | [Add a tool][api] |
| `$.prompt.submit` | [Start a turn from a background job][api] |
| `$.fs`: `read`, `write`, `list`, `stat` and `exists`; `$.process`; `$.env`; `$.session.usage` | [Reach files, processes, and the network][api] |
| `$.settings.read` | [Read all settings, one source, or one key][api] |
| `$.clock` | [Run work in the background][api] |
| `$.agent.list` | [Send and receive messages between sessions][api] |
| `$.ui.log` and `$.ui.notify` | [Show something without starting a turn][api] |
| `$.ui.ask` | [Hold a tool call until the user decides][events] |
| `$.ui.resolve` | [Build a tree from elements][interface] |
| `$.state` | [Keep state][interface] |
| `$.fs`: `rename`, `copy` and `remove` | [the declarations][types], under `fs: {` |
| `$.tool.call`, `$.tool.check` and `$.tool.list` | [the declarations][types], under `tool: {` |
| `$.mcp.call` | [the declarations][types], under `mcp: {` |
| `$.plugin.root` and `$.state.get` of the plugin `engine` | [the declarations][types], under `plugin: {` and `state: {` |
| `$.session`: `id`, `root`, `cwd`, `info`, `version`, `surfaces`, `messages`, `append` and `redact` | [the declarations][types], under `session: {` |

### Agents, settings, tools and apps

| Surface | Documentation |
| --- | --- |
| `isolation: "worktree"` on the `Agent` call and `.worktreeinclude` | [Isolate subagents with worktrees, Choose the base branch, Copy gitignored files into worktrees][worktrees] |
| `model` and `effort` of an agent, agents in the background and `SendMessage` to an agent | [Choose an effort level, Run subagents in foreground or background, Resume subagents][subagents] |
| The model aliases and `ANTHROPIC_DEFAULT_OPUS_MODEL` | [Model aliases, Environment variables][models] |
| Deny and ask rules, the permission modes and the sandbox | [How path patterns match, Wildcard patterns][permissions], [Available modes][modes], [Commands that Bash sandboxing covers][sandbox] |
| The tools `Bash`, `PowerShell`, `Edit`, `Write`, `NotebookEdit`, `TaskStop`, `PushNotification` and `AskUserQuestion` | [Tools reference][tools] |
| `timedOutAfterMs` and `backgroundTaskId` in the `Bash` tool's result | [Bash][sdk-types] |
| The `preview` of an option in the ask tool | [Option previews (TypeScript)][sdk-input] |
| A page published on the person's account, and the question before it | [Create an artifact, When Claude Code asks before publishing][artifacts] |
| `sendToClaude` and `canSendToClaude`, of a page's `comments` capability, its `db` capability, and the page tools `publish_files`, `declare_capabilities`, `get_artifact`, `read_comments`, `resolve_comment`, `db_get` and `db_list` | no page; the description the page tools give of themselves |
| `Esc`, `/clear` and `/resume`, and Remote Control from the phone | [Keyboard shortcuts][interactive], [Manage context within a session, Resume a session][sessions], [Start a new session from your phone or browser][remote] |

## What orchestra must not do

Each of these was tried and failed, or gives something up.

- **Write a file in place, or with `ifVersion`:** a reader finds it empty, and a crash leaves it torn (D21).
- **Keep records in `$.store`:** a value goes after 30 days without use, and each configuration folder has a store of
  its own.
- **Follow a link while deleting, or let Git remove a worktree that holds a junction:** the target is emptied (D81).
- **Pass a secret through a typed command:** what is typed and what is printed enter the transcript and the model's
  context (D82).
- **Let the `.catch` of a guarding hook throw or pass the call on:** the call runs ([Handle a hook that fails][events]).
- **Drive the mod in a bare run:** no mod loads there (D79).
- **Give an agent its tree by `cwd`:** outside the session's folders each read and edit asks, and `dontAsk` refuses it
  (D9).
- **Change an `Agent`, `SendMessage` or `Bash` call in `auto` or `plan` mode:** it can be refused.
- **Answer `deny` for each `ask` at `tool.check`:** in `auto` and `plan` that refuses calls nobody would have been asked
  about.
- **Refuse or throw at `vcs.isolate` after `next(e)`:** it is skipped, and the agent starts all the same.
- **Append at `turn.start` what the main conversation's first request needs:** it comes one request late.
- **Declare options of the plugin:** one with choices and no default stops the load, and `$.config.set` finds no options
  in a headless session or in the desktop app (2.1.346 in WSL, 2.1.352 in the app).
- **Call `$.session.compact()`:** a headless session and a command's handler reject it.
- **Know the account by `$.session.identity()`:** it answers `deny` to a person's mod (2.1.352 on Windows).
- **Register a tool at a typed command:** where tools are searched for, as by default, the first request of that turn
  leaves out its name. So the tools are registered at the start, also in a chat that is offered none (2.1.358 on
  Windows).
- **Register a handler after `register` has returned:** the declarations allow it, and Claude Code refuses it (2.1.358
  on Windows).
- **Put `timeout` in front of a search:** in WSL `grep`, `find` and `rg` are functions of the shell, which it cannot
  start, and the hosted Mac has no such program.
- **Register a second hook on an event without a matcher:** Claude Code then refuses the whole mod.
  `claude plugin validate` shows it, and no type check and no test does (2.1.358 on Windows).

## Loading, tests and releases

### D5: The lowest release

2.1.347 is the first release that takes a mod of several files under `mod/` that import each other with the ending
`.ts`. At 2.1.346 the validation ends with 1, "error TS5097". The install, the validation and the type check of the
calls passed at 2.1.347 on hosted Windows, macOS and Linux. Used in: `.claude-plugin/plugin.json`.

The figure must not pass the release that the channel `stable` has, some releases behind the newest: Homebrew's cask
`claude-code` follows it, and so do the packages for apt, dnf and apk as they are [set up by default][setup].
`npm view @anthropic-ai/claude-code dist-tags.stable` prints it.

### D18: The exit code of a typed command

The `exitCode` a command's handler returns is that of the headless run. Where the handler fails and its `.catch` returns
nothing, the run ends with 0, and a script would read the failure as success. So the `.catch` gives the exit code 1
itself. Used in: `mod/index.ts`, `scripts/candidate.sh`.

### D51: What the validation passes over

`claude plugin validate --strict` ends with 0 over a misspelt `disable-model-invocation`, over the value `perhaps` for
it, and over a header that is no valid YAML, such as `description: Runs: one` (2.1.347 and 2.1.352, on Windows and in
WSL). Used in: `checks/pages.check.ts`.

### An imported function that gets `$`

A mod loads only where every function it imports from another file and hands `$` to is written as a function
declaration. With an arrow function in a constant Claude Code would not load the mod, and neither the type check nor a
test showed it (2.1.358 on Windows). Used in: every file in `mod/`.

### D79: Headless runs

- **The mod loads** with `claude --plugin-dir <plugin> -p <prompt>`, and not with `--bare`, on the hosted systems too.
  The documentation says that bare "will become the default for `-p` in a future release".
- **Whether it loaded** is read from an exit code that only the mod gives: without the mod the command's text goes to a
  model as a prompt, and the run can end with 0.
- **`DISABLE_AUTOUPDATER=1`** belongs to a run with a data folder of its own: a terminal session without it installed a
  release into that folder and pointed the person's own `claude` there (WSL).
- **Agents in the background** are stopped ten minutes after the last turn and their reports are lost, unless
  `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS` is 0 (2.1.352 in WSL).
- **The person's `CLAUDE.md`** is read by any run below the home folder, whatever `CLAUDE_CONFIG_DIR` says.
  `claudeMdExcludes` keeps it out (2.1.354 on Windows).
- **The folder under `projects/`** has the path as its name, with each sign but a letter or a digit made a hyphen.

Used in: `scripts/candidate.sh`, `scripts/drive.sh`, `mod/core/issue-text.ts`.

## Permissions and what they protect

### D2: The built-in guard

The guard loads with managed settings or a `managed-mcp.json`, and on a Team or Enterprise sign-in
([Know what happens by default][admin]). By that page, as read on 2026-12-18, it passes over these events of a person's
mod: every `classic.<Event>`, `prompt.compose`, `prompt.section`, `prompt.context`, `prompt.attachment`, `skill.prompt`,
`attribution.text`, `telemetry.log`, `session.compact`, `settings.read`, `session.append` for some doors, and others "in
some other cases". Seen with managed settings on a hosted Linux runner (2.1.352). A Team or Enterprise sign-in was not
tried.

| The managed settings hold | Passed over | The mod's own tool | Its write of a settings file |
| --- | --- | --- | --- |
| one deny rule | `settings.read`, `classic.UserPromptSubmit` | answered | refused |
| `allowedMcpServers` as an empty list | the same two | refused | refused |
| a hook for `WorktreeCreate` | the same two, and `vcs.isolate` | answered | refused |

- `$.tool.register` throws "allowedMcpServers (managed): plugins outside policy may not add tools", and a
  `session.start` handler that does not catch it is skipped from there on.
- **What orchestra loses there:** the title by which it names a conversation, the refusal of a permission prompt while
  the person is away, its hold on Claude Code's reminder, and naming the files of a work after a compaction. With a hook
  for `WorktreeCreate` that hook makes the agents' copies, and at which commit they stand is its own matter.

Used in: `mod/events/title.ts`, `mod/events/prompt.ts`, `mod/ops/away.ts`,
`mod/events/away.ts`, `types/index.d.ts`.

### D9: A deny rule and the copy of a file

An agent works on a copy of the person's files. 18 forms of a deny rule were tried in six scopes:

| The rule | Holds for the copy | Holds for the original |
| --- | --- | --- |
| relative: `name.txt`, `./notes/name.txt`, `dir/**`, `*.ext`; and `~/**/name.txt`, `//**/name.txt` | yes | yes |
| `/notes/name.txt` in the project, local, `--disallowedTools` and managed scopes | **no** | yes |
| `~/<folder>/notes/name.txt` and `//<folder>/notes/name.txt` | **no** | yes |
| `Write(notes/name.txt)`; `/notes/name.txt` in the user scope or a `--settings` file | no | no |

- **So orchestra asks about the original.** `$.tool.check` with its path agreed with the real call in 246 of 246 cases
  on each side. With the copy's path it is wrong, since it judges from the session's folder. One exception: `Edit` and
  `Write` refuse a file that a `Read` rule denies, and the check of a `Write` does not tell (2.1.354 on Windows).
- **A deny can also mean that Claude Code cannot tell the file.** With `Read(//**/secrets/**)` in force it refuses
  `cd "app/[id]"; cat page.tsx`, since it cannot follow a `cd` into a folder with square brackets in its name. The check
  names the rule all the same, and only its `reason` tells the two apart. By its whole path in quotes the file is read
  (2.1.358 on Windows).
- **A long command can be refused for a word in it.** With `Bash(set)` in force five commands of 11,018 to 17,693
  characters were refused, which only held that word in a sentence (2.1.358 on Windows), and later seven of 4,399 to 29,853
  for "set" or "env" in a text or a program. Whether the length alone brings it about is not known. The `reason` repeats the
  whole command.
- **`$.state.get({ plugin: 'engine', key: 'rules' })`** gives every rule in force.
- **`$.tool.check` is rejected** for a tool the session lacks, as under `--tools` (2.1.358 on Windows).

Used in: `mod/events/allow.ts`, `mod/io/deny-rules.ts`.

### D14: A tool of the mod draws no permission prompt

A tool that the mod answers at `tool.call` ran in all six permission modes with nobody asked. Answered at `tool.run`, it
is asked about in `default`, `acceptEdits` and `plan`, and refused in `dontAsk`. The model cannot type a mod's command:
the `Skill` tool refuses it, and a scheduled one arrives as a plain prompt (2.1.352 on Windows). Used in:
`mod/events/tools.ts`.

### The question that a mod puts to the person

- **An `ask` of a mod's at `tool.check`** opens Claude Code's own dialog, with the mod's words as `decision_reason`, in
  the modes default, accept-edits, auto and bypass. In plan mode the dialog opens without the words.
- **`e.approver`** is `undefined` where no dialog can open: with no host that answers, and in `dontAsk` mode also with
  one.
- **The reason of a `deny`** reaches the model word for word.

Seen with 2.1.358 on Windows. Used in: `mod/events/shell.ts`.

### D60: A read outside the project

A `Read` or `cat` of a file outside the session's folder and the agent's own tree asks in default and accept-edits mode,
and in plan mode without the classifier. It is refused in `dontAsk`, and asks nothing in `auto`, in `bypassPermissions`
and in plan mode with the classifier. The plugin's own pages count as such files.

- **A mod's `allow` at `tool.check`** ends the question for the `Read`, `Grep` and `Glob` tools, and not for a shell
  command. A rule of the settings names itself in the verdict beneath, and stands (2.1.354 on Windows, 2.1.352 in WSL).
  `$.tool.check` asked by the mod itself passes that handler too, so its `allow` counts there (2.1.358 on Windows).
- **The path in the event** names a junction as it was written, so without a look of one's own the file behind it is
  read with no question (2.1.354 on Windows).
- **`$.session.id()` and `$.session.root()`** name the main conversation's there, so an agent is known by its `agentId`
  (2.1.353 on Windows).

Used in: `mod/events/allow.ts`.

### D61: The permission mode

`$.state.get({ plugin: 'engine', key: 'mode' })` gives the mode in force. `$.settings.read` gives what the file says,
also where a flag has set another, and the sandbox as it is set: on Windows, which has none, it reads `true` (2.1.347
and 2.1.352 on Windows and in WSL). Used in: `mod/ops/open.ts`, `mod/ops/away.ts`, `mod/io/fault.ts`,
`mod/io/sandbox.ts`.

### D85: `dontAsk` mode and the sandbox

- **`dontAsk`** denies the ask tool and `$.ui.ask`, and `tool.check` still answers `ask` there.
- **The sandbox** confines a call of the mod's only where it is made with `sandbox: true`, which is rejected where the
  sandbox is off, as always on Windows. Such a call writes into a tree under `.claude/worktrees/` and not outside the
  session's folder.

Used in: `mod/io/project-command.ts`, `mod/io/approval.ts`.

### The event right before a person is asked

- **At `tool.check`** an `ask` does not mean that a person will be asked: in `auto` and `plan` the classifier or nobody
  may decide it, and neither the event nor the verdict tells which.
- **`classic.PermissionRequest`** came where a person was about to be asked and nowhere else, in `auto` and `plan` too,
  from the classifier's third block in a row on. A mod's `deny` there ends the prompt, and the turn goes on. A host that
  answers at once is faster, and its yes counts. The event holds no `tool_use_id`.

Seen with 2.1.354 on Windows, with the stand-in as the classifier and not with the review on Anthropic's server. Used
in: `mod/events/away.ts`.

### A changed call in auto mode

Documented under [PreToolUse `updatedInput` in auto mode][hooks]. Seen besides:

- **`Agent`.** In `auto`, and in plan mode with the classifier, a call whose prompt, model and effort a mod changes at
  `tool.call` is refused: "a hook changed this call's input after auto mode reviewed it" (2.1.353 and 2.1.354 on
  Windows).
- **`SendMessage` and `Bash`.** In `auto` a changed message is refused, at the repeat too. A command with a lowered
  `timeout` ran, and the call beside it in the same reply was refused (2.1.358 on Windows).

So orchestra hands on each call as it came there. Used in: `mod/events/checks.ts`,
`mod/events/search-limit.ts`.

### A push held by a dialog

A handler of `tool.call` can hold a `git push` while its dialog stands open, up to the 150 seconds tried: the wait
counts towards neither its own 40 seconds nor the call's `timeout`. Where the handler throws, only a `.catch` that
answers `{ deny }` stops the push (2.1.354 on Windows, 2.1.352 in WSL; not tried in the desktop app). Used in:
`mod/events/push.ts`, `mod/index.ts`.

### Masking the secrets in a text

`$.session.redact` masks the keys of many services, a signed token of three parts, a whole private key and a long value
given to a name such as `password`. Orchestra's own patterns run beside it, since it misses a private key without its
END line, a Stripe webhook secret and keys of OpenAI and Hugging Face. Both miss a password told in a sentence. It also
masks ordinary words, such as "at" in "Passwords: at least 12 characters.", so orchestra leaves standing what this call
alone masks and is a plain word or shorter than 8 characters. A longer piece is still lost. Over 100,000 characters it
is rejected (2.1.347 and 2.1.352 on Windows and in WSL). A million characters in pieces took 12 to 85 ms, by the kind of
text (2.1.358 on Windows). Used in: `mod/io/words.ts`, `mod/core/secrets.ts`.

## Agents and their trees

### D24: Why orchestra makes an agent's tree

- **Claude Code's own** stands on the remote's default branch, or with `worktree.baseRef: "head"` on the commit of the
  folder the call came from. A handler of `settings.read` that lays `"head"` over the person's setting comes too late
  for a work that is opened later in the conversation (2.1.358 in WSL). Where Claude Code can make no tree, as after a
  `git init` in the middle of a session, it answers `{ deny: <reason> }`. So the program makes each tree itself, at
  `vcs.isolate`, and the agent's first turn waits for the handler.
- **Place and name** are those Claude Code gives its own: `.claude/worktrees/agent-<agentId>` under the main checkout,
  also for a session in a linked worktree, on the branch `worktree-agent-<agentId>` (2.1.354 on Windows). `git status`
  shows `.claude/` until `.git/info/exclude` names the folder.
- **`.worktreeinclude`:** the ignored files it names stand in the tree Claude Code makes and not in one the mod makes,
  so there the program copies them.
- **The lock** that Claude Code sets while an agent runs stands on trees of its own making alone (2.1.358 on Windows).
  So a lock on one of the program's is somebody's own, and the program never opens it.
- **An agent's own `git checkout --detach <commit>`** draws a permission prompt in default and accept-edits mode, and
  refused, as `dontAsk` does by itself, it leaves `HEAD` where it was. A mod's `allow` ends the prompt in these three
  modes, and in plan mode it stays (2.1.358 on Windows and in WSL). So the program brings the copy of an agent that is
  asked again to the new commit itself, and allows that one command where a review names the commit.

Used in: `mod/events/isolate.ts`, `mod/events/allow.ts`, `mod/io/make-tree.ts`, `mod/io/remove-tree.ts`,
`mod/core/agent-tree.ts`.

### D34: The model of an agent

The `model` of an `Agent` call has to be one of the four aliases: with a full id no agent starts.
`CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` with `CLAUDE_CODE_SUBAGENT_MODEL` beats it, and `CLAUDE_CODE_EFFORT_LEVEL` the
effort on the call; the effort in the header of an agent's page was not tried (2.1.352 on Windows). Used in:
`mod/core/settings.ts`, `mod/io/check-call.ts`, `agents/check.md`.

### D77: Whose tree it is, and an agent that goes on

- **`vcs.isolate`** carries `{ name, from, for, agentId, base }`, and neither the agent's type nor its order. The
  agent's id is known only once `agent.spawn` has answered, so the commit a new agent began at is read from the branch
  of its copy.
- **A mod's own tree**, answered as `{ path, vcs, branch }`, is where the agent works. `Write` and `Edit` into the
  session's folder are refused there, and a shell redirect is not.
- **A message to an agent that has ended** raises the event again in a new process (`--resume`), and within the same one
  where its tree is gone (2.1.358 on Windows). The agent works in the recorded tree while it stands, and otherwise only
  in one the mod makes anew at that path. A `deny` there reaches nobody with its reason (2.1.354 on Windows).
- **Made anew within `agent.spawn`,** a tree raises no `vcs.isolate`, and the agent works in it at the new commit, in
  the same process and behind `--resume` (2.1.358 on Windows).
- **`{ deny }` from the `.catch`** of `vcs.isolate` stops the start, and no folder is made (2.1.358 on Windows).
- **`isolation: worktree` in the header of an agent's page** counts as on the call, and without Git the start of that
  agent then fails (2.1.358 on Windows). So it stands on the call alone.

Used in: `mod/events/isolate.ts`, `mod/events/checks.ts`, `mod/io/make-tree.ts`, `mod/index.ts`.

### What makes Claude Code see new git

After `git init` and a first commit in the middle of a session Claude Code goes on refusing: "Cannot create agent
worktree: not in a git repository". A compaction changes nothing, although `$.vcs.detect` then answers git. A `/clear`
or a new process does. A tree that the mod makes with `git worktree add` where `next(e)` refuses, and answers at
`vcs.isolate`, is used at once. Used in: `mod/events/isolate.ts`, `mod/io/make-tree.ts`.

### D87: Stopping an agent, and a stop that is typed

- **`$.tool.call({ tool: 'TaskStop', task_id: <agent id> })`** stops an agent and its shell command. A message starts it
  again.
- **A command page typed during a turn** waits until the turn ends, in the desktop app too (2.1.358).
- **`Esc`** in a terminal ends the turn, and the page then runs at once. It stops no agent in the background.

Used in: `mod/io/agents.ts`, `mod/ops/stop.ts`, `mod/events/session.ts`.

### The list of agents

- **After its answer** `$.agent.list()` gives an agent as `completed`, or as `waiting` while a command of its own runs.
  It is gone at the latest 65 seconds later, so the list tells neither which agents a conversation has started nor how
  much one has read; `tokenCount` is there at `agent.report`. One that was stopped stands as `killed` (2.1.358 on
  Windows).
- **A new process** lists no agent of an earlier one until a message has started it again (2.1.354 on Windows).
- **A `/clear`** leaves an agent in the background at work, and its notice starts a turn in the new conversation
  (2.1.346 in WSL).
- **A command of an agent's own** that ends while the agent still works raises no `agent.spawn`. One that ends after the
  agent has answered raises it, with `resume` and an empty `tool_use_id` (2.1.358 on Windows).

Used in: `mod/io/agents.ts`, `mod/io/looks.ts`, `mod/events/checks.ts`, `mod/ops/end.ts`, `mod/ops/stop.ts`.

### An agent that ends without a report

Claude Code hands an answer of its own to `agent.report` then, in auto mode "The subagent ended without delivering a
report". An API error that ended the agent is told to the main conversation beside the text that `agent.report` may
change, "Agent terminated early due to an API error:", so orchestra's records hold none of its words (2.1.354 on
Windows). Used in: `mod/events/checks.ts`.

### Git as a mod starts it

Claude Code switches the repository's hooks off in each Git a mod starts, by `core.hookspath` with the null device
behind the person's own settings (2.1.352 in WSL, 2.1.354 on Windows). Used in: `mod/io/git.ts`.

**A Git that would ask for a sign-in.** `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never` keep it from asking in the
terminal and by its credential manager. The program that `SSH_ASKPASS` names, as Git Bash sets it, still opened a window
until `GIT_ASKPASS` was empty too (Git 2.52.0 on Windows). Used in: `mod/io/git.ts`.

**A first commit that keeps the person's files.** With `core.autocrlf` at `false` before the first commit a merge taken
back gave every file back byte for byte; without it two files differed on Windows (Git 2.52.0 on Windows, 2.53.0 in
WSL). Used in: `mod/io/git-setup.ts`.

### What the Bash tool does with the slow search by itself

At its limit, 120 seconds by default, the tool does not end the search, and moves it to the background. In a headless
run the search is stopped after ten minutes there. In a conversation somebody sits at nothing stops it: a loop of an
agent's that only read ran on for eight and a half hours, long after the agent had ended (2.1.358 on Windows).

- **How it is told.** The result holds `timedOutAfterMs` and `backgroundTaskId`, which have no value where the command
  ended in time.
- **`TaskStop` with that id** ended the search within 16 ms and left no process of it. The model reads "It is running
  now" unless the result loses its fields on the background.

The stop was not tried on macOS. Used in: `mod/events/search-limit.ts`.

## Files and folders

### D21: Files written through `$.fs`

- **A rename is safe.** No read of a file replaced by a rename was empty, torn or missing: 166,200 reads on Windows,
  144,984 in WSL, 143,800 on hosted Linux, Windows and macOS. None was torn in 510 kills.
- **A write in place is not.** With `ifVersion` no update is lost, but a reader found the file empty in 1,657 of 13,000
  reads on Windows and 3,793 of 15,056 in WSL, and on each hosted system. Kills left it torn (3 of 150 on Windows, 7 of
  90 in WSL).
- **On Windows a rename over a file that another program holds open is refused** with `EPERM`, the old file whole, and
  lands once the holder lets go. Orchestra tries for up to 10 seconds, a chosen figure. After a kill a file stayed shut
  for eight minutes, twice.
- **4 MiB** is the most `$.fs` writes, and reads, in one call. The old file stays unharmed.
- **What orchestra builds from it.** Every file is written under a temporary name and renamed, with no lock between
  conversations: of two changes to one file in the same moment the later stays.

Seen with 2.1.352 on Windows and the hosted systems, 2.1.346 in WSL. Not tried: a power cut, a sleep of the computer, a
synchronised folder and a network drive. Used in: `mod/io/store.ts`, `mod/io/page-file.ts`,
`mod/ops/gate.ts`.

### D22: Copying a folder

`$.fs` takes at least three times as long as `robocopy` or `cp`, and loses empty folders. With `/XJ` `robocopy` copies
nothing of a junction, and without it the target's files as real ones.

**Times and rights.** `robocopy`, `cp -Rp` and `$.fs.copy` keep a file's time, and `cp -R` does not. In WSL `$.fs.copy`
turned mode 644 into 600.

Used in: `mod/text/folder.ts`, `mod/io/make-tree.ts`.

### D23: One path for each folder

`$.fs.stat` with `resolve` follows links, junctions, dots and relative paths (2.1.352 on Windows and the hosted systems,
2.1.346 in WSL). Used in: `mod/io/scope.ts`.

### D81: A junction while deleting

`$.fs.list` gives `isLink: true` for a junction, and `$.fs.stat` calls it a folder. A walk that went by the list left
the target's 5 files, and one that went by `stat` emptied it. `$.fs.remove` takes the junction alone, and rejects on a
folder that holds something. `git worktree remove` empties the target of an ignored junction, as `node_modules` can be,
and ends with 0. Claude Code's own removal of a worktree leaves it whole, and so do `rm -rf` in Git Bash and
`Remove-Item -Recurse` in PowerShell 5.1 (2.1.352 on Windows). Used in: `mod/io/remove-tree.ts`,
`skills/remove/SKILL.md`.

### The words of a call that fails

`$.process.run` rejects with `$.process.run(<program>) failed to start: ENOENT: ...` for a program that is not there,
and with `$.process.run(git) aborted: still running after 500ms` for one that outlasts its time (2.1.352 in WSL, 2.1.358
on Windows). It takes ten minutes at most. A child of `$.process.spawn` that ran for eleven gave its exit code (2.1.346
in WSL). Used in: `mod/io/git.ts`, `mod/io/plan-tier.ts`, `mod/io/fault.ts`,
`mod/io/git-setup.ts`, `mod/io/folder.ts`, `mod/io/project-command.ts`.

## The conversation

### How long a handler may run

| Event | The time |
| --- | --- |
| `command.run`, `turn.start`, `tool.call` | 40 seconds of its own. A wait by `$.clock.sleep` counts, and the time in `$.process.run` or `$.ui.ask` does not |
| a `.catch` | 15 seconds |
| `session.end` | 1.5 seconds for all handlers together, `$` calls included |

`next.budget.remainingMs` says what is left. A loop without a pause is stopped after 20 seconds. A promise that was
given up can run on, so code looks at `next.signal` before it writes. Used in: `mod/io/fault.ts`, `mod/io/store.ts`,
`mod/io/folder.ts`, `mod/events/push.ts`, `mod/ops/end.ts`.

### What outlives a reload, a clear and a resume

- **`$.state`** outlasts a reload of the mod and a rewind, and is empty after `/clear`, `/resume`, `/branch` and
  `--resume`.
- **A value written with `lasts: 'transcript'`** comes back after `/resume`, `/branch`, `--resume` and `--fork-session`,
  as a `state.set` of the engine's own. By then `$.session.id()` is the new one, and what a handler of that event writes
  stays. In a new process it comes before `session.start`.
- **Such a value joins the transcript with a turn,** so it is lost where a typed command wrote it and the process ended
  without one. A rewind behind the point where it was written empties it and raises no `state.set`. What the mod writes
  after `next(e)` of `session.load` stays, and is kept.
- **A `$.state.get` after `next(e)` of `session.load`** still reads what stood there before the swap.
- **Every `$.state.get` of one event's handlers** reads what stood as the event began, also behind a dialog that stood open
  meanwhile, until a `$.state.set` with `ifVersion` misses: from then on each reads what stands (2.1.358 on Windows).
- **`classic.SessionStart`** is raised before the value is back, and with the old id after `/resume` and `/branch`.
- **A variable of the module** outlasts a `/clear` and is lost at a reload.
- **`session.start`** is raised for a new process, `--resume` among them, and at a reload, and not by `/clear`,
  `/resume` or `/branch`. The file at `transcriptPath` is there by then only where the conversation goes on.
- **After `/clear` and `/branch`** the tools stay offered until `$.ui.invalidate('tool.offer')`.
- **An agent** runs on after `/clear`, `/resume` and `/branch`, and reports to whichever conversation is open then.

Seen with 2.1.358 in WSL. Used in: `types/index.d.ts`, `mod/index.ts`, `mod/events/session.ts`,
`mod/io/offered.ts`, `mod/io/said.ts`, `mod/io/store.ts`.

### What a mod learns of its session

- **`$.session.root()`** stays the folder the session was started in, until the person's `/cd`. `$.session.cwd()`
  follows the shell, and in an agent with a tree gives that tree.
- **`$.plugin.root`** has backslashes on Windows (2.1.358).
- **`$.session.id()`** is the name of the transcript. `platform` in `$.session.info()` is `wsl` in WSL. `scratchpadDir`
  is missing in a headless run.

Seen with 2.1.347 and 2.1.352 on Windows and in WSL. Used in: `mod/io/scope.ts`, `mod/io/folder.ts`,
`mod/events/allow.ts`, `mod/events/shell.ts`, `mod/events/session.ts`.

### D29: Who sent a prompt, and the frame of a paste

- **The origin.** What the person types has the origin `composer`, in a terminal, in the desktop app and in the editor
  extension, and what comes from the phone `bridge`. A headless run's is `sdk` and a notice's `task-notification`
  (2.1.352 on Windows).
- **A paste** of four lines or more, and a long one, stands between `<pasted_content id="...">` and
  `</pasted_content id="...">`, with the typed words outside. Tried in a terminal (2.1.354 on Windows, 2.1.352 in
  WSL) and seen in the desktop app (2.1.358 on Windows). A command at the head of a paste is not run.
- **A prompt that a handler of `prompt.submit` replaces** stands nowhere: the request, the transcript, the screen and
  the history hold the mod's text (not tried in the desktop app).

Used in: `mod/events/answers.ts`, `mod/events/prompt.ts`, `mod/events/command.ts`, `mod/events/page-answers.ts`,
`mod/core/block.ts`.

### A line beside a prompt

What a handler of `prompt.submit` gives as `context` stands in the turn's first request, ahead of the person's words. A
command that the mod answers itself raises `command.run` alone and no `prompt.submit`; a page for the model raises both,
`command.run` first. In a terminal the event comes as a message is sent, also during a turn, when it can still be taken
back (2.1.354 on Windows, 2.1.352 in WSL). Used in: `mod/events/prompt.ts`, `mod/events/away.ts`.

### The first request of a turn

The main conversation's first request does not wait for `turn.start`: a row appended there came with the second, and one
appended at `prompt.submit` with the first. An agent's first request waits up to 3 seconds, so a row appended at its
`turn.start` is in it (2.1.347 and 2.1.352 on Windows and in WSL). A prompt that the mod sends raises no `prompt.submit`
in that mod. A row added behind `next(e)` at `session.compact` reaches the next request too, as a "Note from the
orchestra plugin, not from the user" (2.1.358 on Windows). Used in: `mod/io/tell-model.ts`, `mod/events/week.ts`,
`mod/events/prompt.ts`, `mod/events/session.ts`, `mod/ops/away.ts`.

### Claude Code's reminder after silent steps

A handler of `prompt.attachment` for the kind `silent_turn_reminder` that answers `{ text: null }` keeps the reminder
from the model. The declarations do not name the kind (2.1.358 on Windows). Used in: `mod/index.ts`,
`mod/events/reminder.ts`.

### D15: What a plain chat gains

- **22 tokens**, on Haiku and on Opus: Claude Code words its own description of the `Agent` tool differently once a mod
  handles `vcs.isolate`. Without the handler of `tool.offer` it would be 427 (2.1.358 on Windows).
- **The tools come back** in the request of the typed page, by `$.ui.invalidate('tool.offer')` at `command.run` and
  `breakPromptCache: true` at `tool.offer`.
- **An agent and tools that are offered during a call** stand in the next request of the same turn (2.1.358 on Windows).
- **The prompt cache** holds where the tools are offered by name, Claude Code's default: the page's turn read 33,442
  tokens from it. With their schemas it read none and wrote 37,889 (2.1.352 on Windows).

Used in: `mod/events/offer.ts`, `mod/io/offered.ts`.

### D73: Words of a handler's own for Claude

- **`$.prompt.submit`** is refused as long as the handler of `command.run` or `tool.call` runs: "it would wait on the
  turn this hook is holding". A timer of 0 milliseconds helps at a command alone, where setting it is the handler's last
  step (2.1.358 on Windows and in WSL).
- **Within a turn** the `context` in the answer of `tool.call` reaches Claude with that call's result, as a reminder
  that the person does not see (2.1.358 in WSL).

Used in: `mod/ops/away.ts`, `mod/index.ts`.

### D75: The title of a conversation

`session_title` of `classic.UserPromptSubmit` holds the desktop app's own title from the second prompt on, and nothing
documented tells it from one the person typed (2.1.358 on Windows). A hook can set a title at a prompt and at a session's
start alone, never within a turn, and it replaces the person's own without a refusal. So orchestra sets none.

Used in: `mod/events/title.ts`.

### D82: What a command prints, and a long result

What a mod's command prints enters the transcript and the model's next request, and so does what the person types behind
the command's name, a secret too. The model receives a tool's result whole up to 50,000 characters. Of one of 50,892 it
received 83 lines and the path of the file that holds the rest (2.1.352 on Windows). Used in: `mod/events/command.ts`,
`mod/io/said.ts`.

## The account and the week

### D13: The share of the week

`$.session.usage()` gives no window before the first reply, then `seven_day` with its share and reset. In an idle
session the figure stays the last reply's, and `session.measure` comes with the next reply that moved it (2.1.352 on
Windows). With an API key Claude Code reads no limit from a reply, and the list stays empty (2.1.358 in WSL, with the
stand-in). After a change of account in the desktop app a new session went on with the work (2.1.358). Used in:
`mod/io/usage.ts`, `mod/events/week.ts`.

**The commands that call no model.** `claude auth status` gives the plan as `planTier`, beside the account's address,
which orchestra neither keeps nor shows. `claude -p /usage` gives `usage_report.rate_limits.extra_usage.is_enabled`,
seen as `false` where usage credits are off (2.1.354 on Windows); nobody has tried it where they are on. Used in:
`mod/io/plan-tier.ts`, `mod/io/credits.ts`.

### D12: A turn that ends by an error or a limit

`turn.complete` then has `"reason":"error"` and an empty answer (2.1.352 on Windows). At the five-hour limit:

- **`$.session.usage()`** names the window `five_hour` with 100 % and its reset, and lists it no longer once that has passed.
- **In a terminal** Claude Code went on by itself 51 to 111 seconds after the reset, in four runs, by a prompt of the origin
  `auto-continuation`. It did so too where a mod's prompt had begun a turn 60 seconds after the reset, so that Claude was
  told twice.
- **Through the desktop app's connection** (`--input-format stream-json`) nothing came by itself within that time, and a
  prompt that a mod's timer submitted began a turn.

Seen with 2.1.358 in WSL, with the stand-in and a server on the same computer that answers as at the limit; which share
Anthropic's own service names was not seen. Used in: `mod/events/away.ts`, `mod/events/week.ts`.

### D74: A timer in an idle session

`$.clock.after` fired within 7 ms of its time in an idle session, headless and in a terminal, and `$.prompt.submit` from
it started a turn (2.1.352 on Windows). `$.clock.every`, by which orchestra looks at the clock each minute, did so too: a
turn that was to begin five minutes after a reset came 305 seconds after it in a terminal and 331 seconds after it over the
desktop app's connection, with the stand-in and a reset minutes ahead (2.1.358 in WSL). Not tried: a real sleep of the
computer, and a reset that lies hours ahead.

**The timer ends with the program of its conversation,** and the desktop app ends that of an idle one where the computer's
memory runs short: 18 times from 4 to 29 December 2026 on one computer, after 3 minutes to 6 hours without work, and never
one at work. The app's own log says so, as "pressure evicting ... (idle 827s)" and "Pausing session ... (governor_evict)"
(2.1.358 and earlier on Windows). After a restart of the app a conversation has no program until it is opened. Anthropic's
documentation says nothing of either. Used in: `mod/events/week.ts`, `mod/text/away.ts`.

### D32: A notice on the phone

`PushNotification`, called by a mod, draws no permission prompt in any mode. It succeeds and answers `pushSent: false`
where Remote Control is off or the person is at the keyboard. With `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` the tool
is missing and the call is rejected (2.1.352 and 2.1.354 on Windows). That one of a mod's reaches a phone was not seen;
an open question of the ask tool did, by Claude Code itself (2.1.358). Used in: `mod/io/away.ts`, `mod/ops/show.ts`.

### A button above the message box

- **A press acts at once,** also while Claude's turn goes on, and `$.ui.log` shows its line during the turn.
- **Behind a turn that the person stopped** with Esc, `$.prompt.submit` is dropped: "the session was stopped and nobody
  has sent input since". With `consent`, called within the press and before it returns, it begins a turn.
- **A press that takes over 10 seconds** is reported as "ui.press: orchestra did not answer within 10000ms". What it
  began goes on to its end, and only a `consent` no longer counts.
- **While a dialog is open,** of the ask tool or for a permission, the terminal hides the row with the button.
- **`$.ui.log`** shows the signs of Markdown as they are.

Seen with 2.1.358 in a terminal in WSL, with the stand-in. Used in: `mod/events/button.ts`,
`mod/ops/away.ts`, `mod/text/away.ts`.

## Questions to the person

### D11: What the ask tool gives back

- **`answers`** in the result is keyed by each question's full text, and holds the label picked or the person's own
  words. Several picks are one string, `Apple, Plum`, with quotation marks around a part that holds a comma, and in the
  desktop app a list of strings (2.1.358 on Windows). A note stands in `annotations[question].notes`.
- **Unanswered** is a question missing from `answers`, or one a host marks by `annotations[question].unanswered` or
  `[No preference]`.
- **A closed dialog** has `isError: true`. In a terminal the turn ends there and the handler is cut short; a timer it
  started runs to its end.
- **After its own timeout** the result holds `afkTimeoutMs`, which none that a person sent held.
- **More than four** options or questions, and in a terminal a `preview`, give `InputValidationError`, and no dialog
  opens.
- **A dialog that `dontAsk` mode refuses** comes back with `result` as "Error: Permission to use AskUserQuestion has
  been denied ..." (2.1.358 on Windows).

Seen with 2.1.354 on Windows and 2.1.352 in WSL, and in the desktop app only what is said of it. Used in:
`mod/events/answers.ts`, `mod/events/away.ts`.

### D78: The program's own dialog

- **`$.ui.ask`** gives the label picked or the words typed. It rejects at `Esc`, in `dontAsk` mode, and in a headless
  run that names no `--permission-prompt-tool` (2.1.347 and 2.1.352 on Windows, 2.1.352 in WSL).
- **The mod hears its own dialog** at `tool.call` where a handler opened it, with `next.origin.plugin` its own name and
  not `engine`. A dialog from a timer comes by no handler, so code that opens one asks first whether it may (2.1.354 on
  Windows).
- **A host** gets a dialog that a handler of `tool.call` opens as a call of `AskUserQuestion`, in bypass mode too
  (2.1.358 on Windows).
- **In the desktop app and on the phone** nobody has looked at a dialog that a typed command opens.

Used in: `mod/events/answers.ts`, `mod/io/long-question.ts`, `mod/io/approval.ts`,
`mod/io/credits.ts`.

### D40: The `preview` of an option

The desktop app draws it, up to 48 columns unbroken in one window. A terminal refuses the question with an error, and
the phone shows it without the `preview`. A sketch in the question's text is drawn whole in a terminal and broken on the
phone. A text in front of a tool call can be missing from the conversation: only one that ends its turn reaches the
person whole for certain (2.1.352 and 2.1.358 on Windows; the editor extension was not tried). Used in:
`guide/asking.md`.

What stands in place of such a text can be a short summary of it: twice of two a link was gone from it in the desktop
app. The transcript holds it as a block of thinking with `thinkingDisplay` at `updates` (2.1.358 on Windows). Nothing that
a mod shows takes its place: a line of `$.ui.log` stands in the conversation of the desktop app and stays there, and did
not come on the phone, over Remote Control (2.1.358 on Windows). So Claude ends its turn with the link, and goes on behind
it where work is left. Used in: `mod/events/tools.ts`, `mod/text/pages.ts`.

## Pages and pictures

### D36: Whether a session can publish a page

The sign is the tool `mcp__claude-artifacts__publish_files` in `$.tool.list()`. A signed-in terminal and the desktop app
have it, and a headless run has not. A tool named `Artifact` is no sign: with an API key its call is refused (2.1.352 on
Windows, 2.1.346 in WSL; in the editor extension the tools are offered, and the list was not read). A deny rule takes
the tool off the list too, and `$.tool.check` tells the two apart: it rejects where there is no such tool, as with
`enableArtifact: false`, and answers `deny` with the rule where one keeps it away (2.1.358 in WSL). Used in:
`mod/io/publish.ts`, `mod/ops/setup.ts`.

### D38: The answers a page sends

- **As a message** (2.1.352 and 2.1.358 in the desktop app): a prompt of the origin `composer` that opens with
  `[Artifact comment sent to Claude]`, names the page's address and the comment's thread, and holds the text word for
  word between a `BEGIN` and an `END` line with the same token, each line behind `> `.
- **As a notice** (2.1.358 in a terminal in the modes `default` and `auto`, and in the desktop app in `default`): a
  prompt of the origin `task-notification` with the type `artifact-auto-react`. It names the page's address and the
  thread and not the text, orders the model to answer in that thread, and says that a comment from the page's code is
  not to be taken as the user's own words.

**A notice that comes late,** once the answers are written down, begins a turn only to say so. Dropped by a hook it stands in
the desktop app as a warning, "A hook blocked your prompt" (2.1.358 on Windows). So the page keeps the thread of its comment
beside the answers, and the program closes it by `resolve_comment` once it has them.

One press can reach several conversations, once as a message and once as a notice: the one that is open beside the page
in the app, and each terminal that published the page. The two name one page by different addresses,
`https://claude.ai/code/artifact/<id>` and `https://claude.ai/artifact/<id>`, and the thread is the same.

`read_comments` gives such a comment only with its thread. Without one it answers that `read_all_comments` shows the
rest and asks the user first. The comment comes within a tag of its own, with its special characters as they were
written.

A press that comes while a turn runs waited in the desktop app until the turn had ended, for 115 seconds over some 15
tool calls, while a message typed there entered the turn within a second. That is what the Agent SDK documents for a
message of the priority `later` ([SDKUserMessage][sdk-types]); the transcript does not name the priority. No hook of a
mod hears of such a message before: neither `session.receive` nor `prompt.submit`. One of the priority `next` raises
`prompt.submit` behind the tool call under way, with the turn's `turnId`, and the text a mod puts in its place reaches
the model in that turn (2.1.358 on Windows, with a stand-in for the model).

The page tools refuse a comment above 4 KiB by their own description, so the comment only says which page and round were
sent, and the answers stand in [the page's database](#the-database-of-a-page). Used in: `pages/decide.html`,
`mod/core/comment-frame.ts`, `mod/events/page-answers.ts`, `mod/io/publish.ts`.

### The database of a page

- **Declared** by `declare_capabilities`, with one rule under `db`: `{ path: "", read: "owner", write: "owner" }`.
  Without a rule everybody the page is shared with reads what lies there. Each later version keeps it, and
  `get_artifact` names it under `capabilities.db`.
- **Read by a mod** through `$.mcp.call`: `db_get` with `slug` and `path`, `db_list` with `slug` and `collection`. The
  first text of the answer is JSON, `{"exists":false}` where there is no document. The documents stand in a second text,
  one JSON object to a line between two lines with a tag, and a line of `db_list` holds `id`, `data`, `updatedAt` and
  `version`. 110 KB in one document came whole. No reading call waits for a change.
  Such a call raises `tool.call` too, in every hook but the calling one, with the mod's name in `next.origin.plugin`; for
  Claude's own calls that is `engine`. What a hook puts into `context` there reaches nobody (2.1.358 on Windows).
- **A press while a command runs.** The comment of a page waits for the end of the turn, and a prompt that a mod submits
  with `wait: false` waits for the end of the command. `$.turn.abort` moves a running shell command to the background,
  where it goes on and brings its result by itself; the agents in the background go on too, and the comment that waited
  begins the next turn at once. In two runs Claude read the answers 3 and 8 seconds after the press, with the comment and
  without one, instead of at the end of a command of 40 seconds (2.1.358 on Windows). A question about a permission that
  is open would be closed by it, so the look runs in `tool.run`, which comes behind that question.
- **On the page** `onSnapshot` first gives what the browser's own copy holds, with `metadata.fromCache` true, and then
  what the server holds. The page's own `set` replaces a document without naming its version.
- **What a mod's call asks.** `$.tool.check` answers `ask` without a rule in the modes default and accept-edits, and
  `allow` in auto. The call itself opened no dialog in any of the three.

Seen with 2.1.358 in WSL, signed in. Not tried: whether `onSnapshot` answers on the phone after hours in the background,
and how the desktop app puts the first press's question whether the page may write to Claude. Used in:
`pages/decide.html`, `mod/io/publish.ts`, `mod/ops/answers.ts`, `mod/events/page-answers.ts`.

### The look of a page on claude.ai

A page follows the look the person chose there: `data-theme` on its root element is `dark` or `light` after a choice of
theirs, and is missing as long as they left it to the system, where `prefers-color-scheme` alone says it. That is what
Claude Code tells its model about artifacts (2.1.358 on Windows); it was not seen on a published page. Used in:
`pages/decide.html`.

### D44: Publishing a page

- **A mod publishes.** `$.mcp.call('claude-artifacts', 'publish_files', …)` with a file's `path` uploads that file, as a
  call of Claude's does, and so does `$.tool.call` by the tool's whole name. The answer's first text is JSON with `url`,
  `slug`, `version`, `title` and `read`, which is `owner` for a page that nobody else can open. A new page is private.
- **A later version** needs the `slug` and the live `version` as `base_version`; a wrong one is refused with 409. It
  keeps the address and the declaration of `comments`, which is a call of its own and makes a version too.
- **The folder.** The page tools take a file from a folder of the session's own alone. One outside was refused without a
  question, though reading it had just been allowed; one in the scratchpad folder was published (2.1.354 in the desktop
  app).
- **The rules.** Where Claude calls, manual and accept-edits mode ask before the first publish and again before the
  declaration of `comments`. Auto and bypass mode asked nothing, with a yes to publishing saved by then (2.1.352). A
  call of a mod's asked nothing in the modes default, accept-edits, dontAsk and auto, and no deny rule stops it, neither
  one for the tool or the server nor `--disallowedTools`. `$.tool.check` says what holds: `deny` or `ask` with its
  `rule` for a rule of the person's, and `ask` without one for the mode's own question. With `enableArtifact: false`
  there is no tool, and the call is rejected. Not tried: plan and bypass mode, and a setting of an organisation's.
- **No network.** A cut connection is answered at once, and one that hangs after 60 seconds. The time within
  `$.mcp.call` does not count against the 40 seconds of a hook.

Seen with 2.1.358 in a terminal in WSL where no other release is named. Used in: `mod/io/publish.ts`, `mod/ops/show.ts`.

### D25: A page in a headless browser

What stands behind the flags with which the page's test starts the browser, seen with Edge 159 on Windows and Chrome on
hosted Linux and macOS:

- **`--screen-info` with `--start-fullscreen`** gives the page exactly the width asked for, in 30 of 30 pictures from
  320 to 1,280 pixels. With `--window-size` a page below about 500 is laid out at
  492, and its picture is cut off at the width asked for, with exit code 0.
- **`--disable-features=msImplicitSignin`:** without it Edge signs a new profile in to the person's Windows account by
  itself.
- **`--disable-features=msWindowTabManagerPublic`:** Edge names each tab to Windows, which shows it in Alt-Tab, a headless
  one too. The entry stays there until Explorer starts anew, with no window behind it: 4 of 4 times where Edge was ended
  by force, and also where Playwright closed it, and never with the switch. Edge documents neither switch.
- **`--disable-gpu`:** a fault of the graphics card's driver can bring down the whole computer.
- **A page gets no network:** `--host-resolver-rules=MAP * ~NOTFOUND` holds for names and for numbers. WebRTC passes it
  by, and `--webrtc-ip-handling-policy=disable_non_proxied_udp` stops that. A path to a folder shared in the network has
  no flag.
- **`--test-type`** keeps away the bar with which Edge warns of such a flag, and which takes 43 pixels of the page's
  height.
- **Firefox** puts "Nightly Private Browsing" into the Start menu within a second of its start, headless and from any
  folder: 2 of 2 without its preference `browser.privacySegmentation.createdShortcut` at true, and none of 2 with it
  (Playwright's Firefox 1586 and 1589 on Windows).
- **Chromium, its headless shell and WebKit** as Playwright 1.66.1 brings them left nothing among the windows, in Alt-Tab,
  in the Start menu or on the desktop, closed or ended by force, without any switch (Windows).
- **`EdgeCore`** holds a copy of Edge that works, where Edge itself was taken away.

Used in: `scripts/page/browser.ts`, `scripts/page-test.ts`, `skills/start/SKILL.md`, `agents/check.md`.

[admin]: https://code.claude.com/docs/en/plugins/mods/admin
[api]: https://code.claude.com/docs/en/plugins/mods/api
[artifacts]: https://code.claude.com/docs/en/artifacts
[auth]: https://code.claude.com/docs/en/authentication
[cli]: https://code.claude.com/docs/en/cli-reference
[costs]: https://code.claude.com/docs/en/costs
[evals]: https://code.claude.com/docs/en/plugin-evals
[events]: https://code.claude.com/docs/en/plugins/mods/events
[headless]: https://code.claude.com/docs/en/headless
[hooks]: https://code.claude.com/docs/en/hooks
[interactive]: https://code.claude.com/docs/en/interactive-mode
[interface]: https://code.claude.com/docs/en/plugins/mods/interface
[loading]: https://code.claude.com/docs/en/plugins/loading
[manifest]: https://code.claude.com/docs/en/plugins/manifest-reference
[models]: https://code.claude.com/docs/en/model-config
[modes]: https://code.claude.com/docs/en/permission-modes
[permissions]: https://code.claude.com/docs/en/permissions
[plugin-cli]: https://code.claude.com/docs/en/plugins/cli-reference
[reference]: https://code.claude.com/docs/en/plugins/mods/reference
[remote]: https://code.claude.com/docs/en/remote-control
[sandbox]: https://code.claude.com/docs/en/sandboxing
[sdk-input]: https://code.claude.com/docs/en/agent-sdk/user-input
[sdk-types]: https://code.claude.com/docs/en/agent-sdk/typescript
[sessions]: https://code.claude.com/docs/en/sessions
[setup]: https://code.claude.com/docs/en/setup
[skills]: https://code.claude.com/docs/en/skills
[subagents]: https://code.claude.com/docs/en/sub-agents
[tools]: https://code.claude.com/docs/en/tools-reference
[types]: https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts
[worktrees]: https://code.claude.com/docs/en/worktrees
