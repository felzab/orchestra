# The files orchestra keeps

Orchestra keeps all it knows in plain files on your computer. This page is for the moment one of them
is damaged or wrong: it says what each file is for, what stands in it, and how to mend it with an
editor, without orchestra.

- [Mending a file](#mending-a-file): start here. It holds a recipe for each thing that goes wrong.
- [Where orchestra does not load](#where-orchestra-does-not-load): how to go on with a work by its files alone.
- [Under the data root](#under-the-data-root) and [under the cache root](#under-the-cache-root): every
  file and folder, what it is for, who writes it and when it goes.
- [What stands in each file](#what-stands-in-each-file): the fields of each file of JSON that has a
  fixed form.

## Where the files are

There are two folders, both named `orchestra`. The **data root** holds what a work is made of. The
**cache root** holds working files, and losing them costs no work.

| System | Data root | Cache root |
| --- | --- | --- |
| Windows | `%USERPROFILE%\.local\share\orchestra` | `%USERPROFILE%\.cache\orchestra` |
| Linux, and WSL on Windows | `~/.local/share/orchestra` | `~/.cache/orchestra` |
| macOS | `~/Library/Application Support/orchestra` | `~/Library/Caches/orchestra` |

Where the variable `XDG_DATA_HOME` or `XDG_CACHE_HOME` holds an absolute path, the folder `orchestra`
lies under that path instead. WSL has its own home folder, so it has its own two roots. Both folders stay where you
uninstall orchestra or the desktop app; [this](#a-work-is-to-go-altogether) is how they go.

Five words are used throughout:

- A **work** is one piece of work you asked for. It has a folder of its own in the data root, named as
  the work is.
- A **session** is one stretch of a work, with a beginning and an end.
- A **conversation** is one of Claude Code's. A session can go through several.
- An **agent** is one of Claude Code's subagents that a session sends out.
- The **ledger** is the list of everything in a work that is still open.

A part of a name in angle brackets differs from file to file:

| In a name | What stands there |
| --- | --- |
| `<work>`, `<session>`, `<NAME>` | the name of the work, of the session, such as `shop-2`, or of the agent |
| `<workspace>` | the key of the folder the work is about. In `waiting/` it is the key of the project's main checkout, also for a work in a linked worktree. [How to work it out](#which-file-belongs-to-a-folder) |
| `<k>` | a number of four digits, from `0001` on |
| `<round>` | the number of an agent's round |
| `<page>` | the name of a page that put decisions to you |
| `<operation>` | the word behind `/orchestra:do`, such as `status` |
| `<file>` | the name of the file that is being written |
| `<signature>` | twelve hex digits that name a fault |
| `<agentId>` | Claude Code's id of an agent, such as `a0123456789abcdef` |
| `<time>` | a moment in UTC, such as `20260102T030405Z` |
| `<id>` | `<time>`, a hyphen and eight hex digits, such as `20260102T030405Z-0a1b2c3d`. In `waiting/` it is the entry's id in the ledger, such as `L-7`; in the name of a temporary file it is eight hex digits alone; in `agent-<id>` it is Claude Code's id of the agent |

## Mending a file

Orchestra never writes over a file it cannot read, with one exception: the file in `held/`, which it
writes anew when a conversation takes the folder. It names the file with the reason, as in
"`<path>` cannot be read: the file is empty", and goes on with the others. So a damaged file stays as
it is until you mend it.

1. **Close every conversation that works on the work**, or wait until it is idle. For a file in `log/`
   or `ledger/` close it. An open conversation can add a line there while you edit, and then its line or
   your change can be lost. It reads every other file anew before it changes it.
2. **Copy the file** to a place outside the two roots.
3. **Open it in a text editor** and compare it with
   [what stands in each file](#what-stands-in-each-file). Change what is wrong and leave the rest, a
   field this page does not name among it: a later version of orchestra may have written it.
4. **Save it as UTF-8 under the same name and close the editor.** On Windows a program that holds the
   file open keeps orchestra from changing it.
5. **Look whether it can be read.** In the project's folder type `/orchestra:do begin`, so that the work
   goes on there, and then `/orchestra:status full`. Under "Health" it names each file of JSON it cannot read.
   Typed in another folder it can miss one: of each unfinished work of its folder it looks at every file
   [with a fixed form](#what-stands-in-each-file), of other works at `work.json` alone, and in `held/` and
   `waiting/` at what belongs to its folder. Of a line in `log/` it says only whether it is valid JSON, and `rulings.jsonl`
   it reads of the work that goes on there alone.

What every file of JSON has in common:

- Text stands in straight double quotes. Between two fields stands a comma, and none after the last. A
  `"` or a `\` inside a text is written `\"` or `\\`.
- A field that takes `null` can be empty: write `null`, or leave the field out, which means the same.
  Every other field has to be there.
- A time has its date, its time to the second and its distance from UTC: `2026-01-02T03:04:05+01:00`.
- A path is absolute and has forward slashes, on Windows too: `C:/Users/ada/shop`.
- A file that ends in `.jsonl` holds one whole JSON object on each line, with no comma between the
  lines. A fault in one line costs that line alone, and orchestra gives its number.

### The file in `held/` is damaged

The file says which conversation works in a folder, and nothing of the work stands in it. Type
`/orchestra:do begin` in the conversation that is to go on with the work: it writes the file anew. Where
several works wait in the folder, the command needs the name of one, as in
`/orchestra:do begin work=shop`.

If no conversation is to go on now, **delete the file**. Nothing is lost, since the same command writes
it anew later. Until then a conversation that is open there changes nothing in the work.

Where the command itself is broken, the file can be written by hand. It holds these three fields, with
the id of the conversation that is to go on and the name of the work. The work is the one whose
`work.json` has your folder as `workspace` and `null` as its own `end`, outside the list of sessions. In
a terminal Claude Code's own `/status`, typed in that conversation, shows the id as "Session ID". The id
of the one that worked last stands under `conversation` in the last line of the file with the highest
number in the work's folder `log/`.

```json
{
  "conversation": "0b6f2c1e-58d4-4c53-9a0e-3f1d2b7c9a10",
  "title": null,
  "work": "shop"
}
```

Leave the file's name as it is, since it is made from the folder's path. Where you do not know which
folder a file in `held/` is for, [work out the folder's key](#which-file-belongs-to-a-folder) and compare.

### Which file belongs to a folder

`<workspace>` is the first 16 hex digits of the SHA-256 of the folder's path, exactly as `workspace` in
`work.json` spells it. For `C:/Users/ada/shop` that is `afb34e72ba2207f4`. Put your path in its place:

```sh
printf %s 'C:/Users/ada/shop' | sha256sum | cut -c1-16
```

That is for Linux and for Git Bash. On macOS write `shasum -a 256` for `sha256sum`. In PowerShell:

```powershell
$hash = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes('C:/Users/ada/shop'))
[BitConverter]::ToString($hash).Replace('-', '').Substring(0, 16).ToLower()
```

### `my-settings.json` is damaged

The file is one object with the names and the values of the settings you changed, and nothing else:

```json
{
  "keepWorkingFilesDays": 30,
  "faultReports": "show-first"
}
```

Mend it, or write it anew with the settings you want. [The configuration](configuration.md) lists every
name with the values it takes. To have every default again, delete the file. Until the file can be read
none of its settings counts, and `/orchestra:do config` changes none of them.

### `work.json` is damaged

Without this file orchestra does not find the work. If the file was cut off, complete it, or write it
anew from [the example](#workworkjson):

- `name` is the name of the work's folder.
- `workspace` is the path of the project's folder: in Git what `git rev-parse --show-toplevel` prints
  there, and otherwise the folder's own path. Where a part of the path is a link, write the path of the
  folder the link leads to; on Linux and macOS `pwd -P` prints it, and in PowerShell
  `(Get-Item <folder>).Target`, with the folder that is the link itself. Upper and lower case count: each name
  is spelled as its folder lists it.
- `sessions`, with each session's `name`, `way`, `start` and `conversations`, can be read from the log: each
  line holds its time, its session and its conversation. The session that goes on has `null` as its
  `end`.
- `end` is `null` while the work is unfinished.

### The project's folder was moved or renamed

Orchestra finds a work by the path of its folder, so it does not know the work in the new place until you write that
path into its files.

Several works can belong to one folder, so look into the `work.json` of every work. Where `workspace` is
the old path or begins with it, as that of a worktree inside the project does, write the new one in its
place, spelled as [`work.json` is damaged](#workjson-is-damaged) says. Do the same with `target` in each file
in `written/`. Then delete each file in `held/` whose `work` is one of these works, since the new path has
another key. In `waiting/` rename the folder that bears the old path's key to the key of the new path.
[How to work both out](#which-file-belongs-to-a-folder).

Git keeps the old path of each agent's copy of the project too. Where copies stand under `.claude/worktrees/`
in the new place, tell Git so for each one, or it takes them for gone:

```sh
git -C "<new path>" worktree repair "<new path>/.claude/worktrees/agent-<id>"
```

Then write the new path of the copy into `tree` in each file of the works' folder `agents/` that names the old
one.

### A line of the log or of the ledger is damaged

Close the conversation first, as step 1 above says.

- **In `log/`**, mend the line or delete it. The log only tells what happened.
- **In `ledger/`**, mend the line and delete it only if you know what stood there. With a line whose
  `event` is `open` the entry itself goes, and with one whose `event` is `close` a finished entry is
  open again. Never give a number a second time: a second `open` of an id is passed over, and the entry
  that opened it first keeps it. Orchestra gives the number after the highest that any line holds, so
  where you delete the only line of an id, write in its place a line that closes the same id, such as
  `{ "id": "L-7", "at": "2026-01-03T09:00:00+01:00", "event": "close", "how": "deleted", "evidence": "the line was damaged" }`,
  and its number stays taken. While a line of the ledger cannot be read, orchestra
  opens no new entry in the work, since that line may hold the highest number: an agent's start or a
  message that would wait then does not go out, and Claude is told which line to mend.

An empty file in either folder can be deleted. Never renumber the others.

### "This work was written by orchestra 1.4.0. Update orchestra to go on with it."

Nothing is damaged. A later version of orchestra wrote the file, and the number is that version's.
Update orchestra, and leave the field `format` alone.

### A work is to go altogether

Type `/orchestra:remove work=<work>`, or `/orchestra:remove` alone for everything orchestra keeps on this
computer. It shows what would go and what stays, asks once, and deletes nothing while an agent of the work
is at work. Nothing brings back what is deleted. Where something could not be deleted, type the same
command again: the work's `work.json` goes last, so orchestra still finds the rest.

By hand:

1. Close the work's conversations.
2. Delete the file in `held/` whose `work` is this work, and each file in `started/` whose `work` is this
   work.
3. Delete the folder of the work's name under the cache root, and at last the one under the data root.

What agents left in the project stays either way. `git worktree list`, typed in the project's folder, names
their copies of it, and `git branch` their branches, each named `worktree-agent-` and an id. The command says how
to delete each of them. By hand, look for them before you delete the work, since its folder `agents/` says which
are its own.

## Where orchestra does not load

Orchestra's program is a [mod](https://code.claude.com/docs/en/plugins/mods/overview), a part of the plugin that runs
inside Claude Code. Where it did not load, Claude answers `/orchestra:status` with one sentence that says so. Look for the
reason first:

- In the desktop app a session in WSL runs no plugin, and one over SSH runs no mod that is installed only on your
  computer ([Where mods run](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run)).
- `"disableAllHooks": true` in your settings stops every mod, and so does `allowManagedModsOnly`, which your
  organization may have set. Started with `--safe-mode`, Claude Code loads nothing of orchestra at all.
- With none of these, `/orchestra:issue` works without the program too: it collects the errors and writes the report.

Meanwhile the work goes on by its files. Give Claude this page and [the operations](commands.md#the-operations), where the
steps under "By hand" do the same as each operation. [`begin`](commands.md#begin) comes first: it finds the work and says
what waits in it. Nothing holds Claude and its agents to orchestra's rules in that time: orchestra refuses no call, stops nothing
at the weekly stop, and asks you nothing before a command of the project runs.

**To note something**, add a line to the file `byhand.md` in the work's folder, and make the file where there is none. The
line holds the time, the operation it stands for, what was done or is to be remembered, and what shows it:

```text
- 2026-01-02T03:04:05+01:00 · note · The old key stays valid until Friday, so change both places · the mail of the provider
```

**To end a session**, first see that none of its agents runs. Then:

1. In `work.json` write the time in place of `null` as the `end` of the session, the last one in the list `sessions`.
2. The whole work ends with it. In `work.json` write
   `{ "at": "2026-01-02T03:04:05+01:00", "how": "done" }` in place of `null` as the `end` outside that list, with
   `stopped` for `done` where you end the work before all of it is built. Read `ledger/` first: no later start shows what
   is still open there.
3. Where a further stage of the work is still to be built, write what that stage builds as `nextStage` into the session.
   Where you no longer want it, take that field out.

[`end`](commands.md#end) holds the whole recipe. Once orchestra loads again, `/orchestra:start` goes on with a work that has
not ended, and shows Claude each line of `byhand.md`, which Claude enters where it belongs.

## Under the data root

"You" in the third column means that you, or Claude at your word, write it with an editor.

### Beside the works

`/orchestra:remove`, typed alone, deletes all of these and every work, once you said yes. Its question
can show you the whole list first. `my-settings.json` and `policies/` go only with "Delete everything".
The note in `written/` on a repository that orchestra set up stays while that repository stands.

| File | What it is for | Who writes it | When it goes |
| --- | --- | --- | --- |
| `my-settings.json` | The settings you chose for all your projects. [The configuration](configuration.md) lists them, with what each takes. Where the file is missing or damaged every setting has its default, and where one value is not allowed that one has | `/orchestra:do config`, and you | When you delete it |
| `policies/<id>.json` | [One yes of yours](#policiesidjson) to a project's command, which orchestra looks up later | Orchestra, when you say yes to a project's command | When you delete it, or tell Claude to take the yes back |
| `written/<id>.json` | [One thing orchestra made or changed](#writtenidjson) outside its two roots. Keep these files: no other place names those things | Orchestra, before it sets up Git in a folder, writes one of Git's settings there or adds a line to Git's exclude file | When you delete it |
| `waiting/<workspace>/<work>-<id>.json` | [One open entry](#waitingworkspacework-idjson) of a work that has ended | Orchestra, as the last session of a work ends, for each step, fault of a dependency and question to you that is still open, and when a note of yours on a page asks back about such a question | When you answer it on a page, when Claude closes it with `settle`, as the work ends where it was closed after an end that broke off, when you remove the work, or when you delete it, because it is done |
| `held/<workspace>.json` | [The conversation that works in a folder](#heldworkspacejson). It locks nothing and never runs out | Orchestra, when a conversation takes the folder | When you delete it. The end of a session leaves it |
| `started/<agentId>.json` | [Which work an agent belongs to](#startedagentidjson), by Claude Code's id of it. Where it cannot be read, orchestra does not know the agent as its own: it records none of its messages, its result is not filed, and Claude Code asks before it reads the work's files | Orchestra, when the agent starts | When you delete it, or when [the work goes](#a-work-is-to-go-altogether). Delete none of an agent that still runs |
| `issues/<signature>.json` | [One fault of orchestra's own](#issuessignaturejson) and how often it was met | Orchestra, at each fault | When you delete it. The report of the fault goes with it, so send it first if you mean to |
| `doctor/` | Where `/orchestra:do doctor` tries whether this computer lets orchestra keep these files | Orchestra | What lies in it, at the end of that test. What a crash left there you can delete |

### In the folder of a work

Orchestra deletes none of these unasked. They go when [the work goes](#a-work-is-to-go-altogether). A
folder in the data root that holds no `work.json` is no work, and orchestra leaves it alone.

| File | What it is for | Who writes it |
| --- | --- | --- |
| `<work>/work.json` | [The work itself](#workworkjson): its folder, its sessions and their conversations | Orchestra, from the first session on |
| `<work>/request.md` | What you asked for, in your words: each sentence on a line of its own behind its number and a full stop. What you add later stands below under a heading with its date and goes on counting. Keep the numbers, since other files name them | Orchestra |
| `<work>/byhand.md` | What was done by hand [while a part of orchestra was broken](#where-orchestra-does-not-load), one thing on each line: `- <time> · <operation> · <what was done> · <evidence>` | You or Claude. Each `/orchestra:do begin` shows the lines and leaves them there. Claude enters each one by its own operation, and takes it out of the file once it is entered or you said no to it |
| `<work>/rulings.jsonl` | [Your answers](#workrulingsjsonl), one on each line | Orchestra, at each answer you give Claude in a dialog, when your answers from a page come, and where Claude records what you said in the chat. Something in it that looks like a secret is taken out first |
| `<work>/log/<k>.jsonl` | [What happened](#worklogkjsonl), one thing on each line. A file that has reached 1 MiB takes no more lines, and the next number begins | Orchestra |
| `<work>/ledger/<k>.jsonl` | [What is open and what was closed](#workledgerkjsonl), one step on each line, in files as the log's | Orchestra, where an agent asks Claude something, its start or a message to it waits, for each question to you, and for what Claude enters with `settle`: an action, a step or a fault of a dependency |
| `<work>/agents/<NAME>.json` | [One agent](#workagentsnamejson) and how far it is | Orchestra, from the agent's dispatch on |
| `<work>/briefs/<NAME>.md` | The order an agent was given. The agent's name is taken once the file stands, and the start of an agent of that name reads it | Orchestra, as the agent goes out |
| `<work>/messages/<NAME>.md` | The messages between the coordinator and an agent. Each stands below a heading `## <time> · round <n> · <who> to <whom>`, as it was sent, between two fences of backticks, and a line below it says where it was not delivered | Orchestra, at each such message |
| `<work>/reports/<NAME>.<round>.json` | [What an agent answered in one round](#workreportsnameroundjson), as data | Orchestra, as the round ends |
| `<work>/reports/<NAME>.<round>.md` | The same answer as a page to read | Orchestra, from the data, each time it writes that file. A change made by hand to the data is not shown here |
| `<work>/asked/<page>.json` | [What a page that put decisions to you asked](#workaskedpagejson), each time it was given out | Orchestra, at each `show` call that builds a page, at the one that hands over the page's link, and when your answers come |
| `<work>/answer.md`, or another file Claude made there | The answer to your question, or notes and trials for the work, as whoever checked it could read them | Claude |

The files that end in `.md` are plain text. But for the forms named above nothing in them can break:
edit them as you like.

An earlier version of orchestra could build a work by a written plan. The folder of such a work can hold a `plan.json`,
an `amendments.jsonl` and the folders `design/`, `specs/` and `notes/` too, and its other files fields and lines that this
page does not name. Orchestra reads none of them any more and leaves them as they are. A work that was still going by such
a plan is ended by the next `/orchestra:start` in its folder, which says so: your files and the work's Git branch stay, and
Claude can begin it anew with what is left.

### Left by a write that was cut short

| File | What it is for | Who writes it | When it goes |
| --- | --- | --- | --- |
| `<file>.tmp-<id>` | Orchestra writes each file under such a name beside it and then gives it the right one, so the file itself is always the old one or the new one, whole | Orchestra | At once. One that a crash left stays, and nothing reads it. Delete it while no conversation works on the work |

## Under the cache root

None of these needs mending. Delete what you like while no conversation works on the work.

One more file lies outside both roots: while a command of the project's own runs, what it prints stands in the
system's temporary folder, in a file named `orchestra-` and eight hex digits. It goes when the command ends. One that
a crash left there, or the stop button, `Esc` in a terminal, you can delete.

A page that puts decisions to you lies outside both roots too, where Claude Code names a scratchpad folder for the
session: in `pages/` in that folder, since Claude can publish a page only from a folder of the session's own.
Orchestra never deletes it there.

| File or folder | What it is for | Who writes it | When it goes |
| --- | --- | --- | --- |
| `doctor/` | Where `/orchestra:do doctor` tries whether this computer lets orchestra keep its files | Orchestra | What lies in it, at the end of that test |
| `<work>/<session>/scratch/<NAME>/` | The working files of an agent | The agent itself, which orchestra lets write there | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/scratch/agent-<id>/set-up.txt` | The project's set-up command, what became of it, and the last 40 lines it printed in an agent's own copy of the project | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it. While the agent's copy of the project stands, it stays |
| `<work>/<session>/scratch/agent-<id>/set-up.json` | [What that command left](#worksessionscratchagent-idset-upjson) in the copy that Git does not ignore, so that it is not taken for the agent's work | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it. While the agent's copy of the project stands, it stays |
| `<work>/<session>/captures/` | Pictures of the pages Claude looked at | Orchestra, for each page Claude has rendered | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/pages/` | The pages that put decisions to you, with their pictures, where Claude Code names no scratchpad folder for the session | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/gate/` | What the project's own check printed, one file for each command that ran. More than a million characters go on in a second file, which has `.2.txt` behind the first one's name, then in `.3.txt` and so on | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |

## What stands in each file

A field inside another is written with a dot, as `end.how`, and one of each entry of a list with `[]`, as
`sessions[].name`. Where a field takes certain words, the second column gives all of them.

### `policies/<id>.json`

| Field | Takes | What it holds |
| --- | --- | --- |
| `id` | text | The file's name without its ending |
| `words` | text | Your yes in your own words, or the answer you chose |
| `question` | text | The command, as it was shown to you |
| `work` | text | The work in which you said it |
| `at` | a time | When |
| `workspace` | text | The path of the project's folder, as `work.json` spells it |
| `digest` | text | The SHA-256 of the command's text, so that a changed command is shown to you once more |

### `written/<id>.json`

| Field | Takes | What it holds |
| --- | --- | --- |
| `kind` | one of `excludeLine`, `git`, `gitConfig` | What was made: in this order a line in Git's exclude file, a Git repository or a setting of Git |
| `target` | text | Its path, such as `C:/Users/ada/shop/.git/config` for a setting of Git |
| `value` | any value or `null` | What was written there, such as `core.longpaths=true` or the line itself, and `null` for a Git repository |
| `work` | text or `null` | The work it was done for |
| `session` | text or `null` | The session it was done in |
| `at` | a time | When |
| `takenBack` | a time or `null` | When it was taken back |

### `waiting/<workspace>/<work>-<id>.json`

The entry as it last stood in the [ledger](#workledgerkjsonl) of the work.

| Field | Takes | What it holds |
| --- | --- | --- |
| `id` | text of the form L-7 | The entry's id in that ledger |
| `at` | a time | When it was opened |
| `kind` | text | What sort of entry it is |
| `text` | text | What is to be done |
| `holder` | text | Who has to do it. `nobody` stands with a finding of an earlier version that Claude left as it is |
| `trigger` | text or `null` | What it waits for |
| `agent` | text or `null` | The agent whose start or message is held back, or that asked the question |
| `options` | a list of texts or `null` | With a question to you: what you can choose from |
| `recommended` | text or `null` | With such a question: what is recommended |
| `note` | text or `null` | With such a question: what to know before you answer |
| `askedAt` | a time or `null` | With such a question: when it was put to you |
| `class` | one of `important`, `minor`, `optional`, or `null` | With a finding of an earlier version: how much it matters |
| `ruling` | a whole number, 1 or more, or `null` | With such a finding: the number of your answer by which it stays open |
| `work` | text | The work that ended |
| `movedAt` | a time | When the work ended and the entry came here |

### `held/<workspace>.json`

[How to mend it](#the-file-in-held-is-damaged) has an example.

| Field | Takes | What it holds |
| --- | --- | --- |
| `conversation` | text | The id of the conversation, as Claude Code gives it |
| `title` | text or `null` | Its title at its last prompt, the one you gave it included. Orchestra writes it at each prompt where it has changed, with `[removed: looked like a secret]` in place of a secret. `null` until the first prompt after the conversation took the folder |
| `work` | text | The work it works on |

### `started/<agentId>.json`

| Field | Takes | What it holds |
| --- | --- | --- |
| `work` | text | The work the agent belongs to |
| `name` | text | The agent's name, under which its record and its order stand in the work |
| `type` | text | The type of agent: `general-purpose` |
| `session` | text | The name of the session that sent it out |
| `conversation` | text | The id of the conversation that sent it out. The agent reads and writes in its work while the folder's file names this conversation or the conversation running in the same Claude Code. So after a `/clear`, where the new conversation takes the folder back with `/orchestra:start`, the agents sent out before go on, as designed; where another conversation took the folder, they read and write there no more, and the conversation that lost it stops them at its next look. Two more cases count as the same holder, since orchestra compares conversation ids alone. One: a running Claude Code switches by `/resume` to the conversation that took the folder, and its agents go on reading and writing in the work. Two: the conversation is resumed in a second Claude Code, which keeps its id, and the agents of the first go on while the second holds the work |

### `issues/<signature>.json`

| Field | Takes | What it holds |
| --- | --- | --- |
| `signature` | text | The file's name without its ending |
| `count` | a whole number, 1 or more | How often the fault was met |
| `firstSeen` | a time | When it was first met |
| `lastSeen` | a time | When it was last met |
| `report` | an object | The fault itself, without your words, paths or names |
| `report.signature` | text | The same signature again |
| `report.versions` | an object | What ran |
| `report.versions.plugin` | text | Orchestra's version |
| `report.versions.claudeCode` | text | Claude Code's version |
| `report.versions.system` | text | The system and its version |
| `report.where` | an object | At which event, and in which operation, it came up |
| `report.where.step` | text or `null` | The step of the operation that broke, where it named one |
| `report.what` | an object | The class of the error and where in orchestra's code it arose |
| `isShown` | true, false or `null` | Whether you were shown the whole report of the fault |
| `newer` | text or `null` | The newer release of orchestra that was named to you with this fault |

### `<work>/work.json`

| Field | Takes | What it holds |
| --- | --- | --- |
| `format` | `1` | The form of this file. Leave it |
| `name` | text | The name of the work, which is that of its folder |
| `kind` | one of `build`, `research`, `question`, `review`, `plan` | The sort of result you asked for. `review` and `plan` are of an earlier version, and orchestra reads them as `question` |
| `workspace` | text | The path of the folder the work is about |
| `remote` | text or `null` | The address of the project's remote repository |
| `pluginVersion` | text | The version of orchestra that made the work |
| `createdAt` | a time | When the work was made |
| `confirmed` | a time or `null` | When you said yes to the work as it was described to you |
| `end` | an object or `null` | The end of the whole work, `null` while it is unfinished |
| `end.at` | a time | When it ended |
| `end.how` | one of `done`, `stopped` | Whether every session was finished, or you ended it before that |
| `sessions` | a list | The sessions, the oldest first |
| `sessions[].number` | a whole number, 1 or more | Its number |
| `sessions[].name` | text | Its name |
| `sessions[].branch` | text or `null` | Its branch in Git |
| `sessions[].base` | text or `null` | The branch it started from |
| `sessions[].conversations` | a list | The conversations that worked on it |
| `sessions[].conversations[].id` | text | The id of the conversation, as Claude Code gives it |
| `sessions[].conversations[].title` | text or `null` | The title orchestra last gave it. `null` too once you have given the conversation another one, or once orchestra gave it one for a later session or another work, which then holds it |
| `sessions[].conversations[].since` | a time | When it joined the session |
| `sessions[].start` | a time | When the session began |
| `sessions[].end` | a time or `null` | When it ended, `null` while it goes on. `/orchestra:do end` writes it, and the next one can then be opened |
| `sessions[].way` | one of `quick`, `simple`, `thorough` | The level its work is checked at. `quick` stands for a `simple` work that nobody checks, since only a few words or a single thing of the look change, unless more than about 300 lines change |
| `sessions[].wayReason` | text or `null` | Why |
| `sessions[].stoppedAt` | a time or `null` | When you stopped the session's agents or let them finish. While it is set no agent starts; `null` once you went on |
| `sessions[].isSwitching` | true, false or `null` | Whether you let the agents finish before a change of account, so that you are told when the last one has ended. A missing field means `null` |
| `sessions[].isBranchOurs` | true, false or `null` | Whether orchestra made the branch. It never deletes another one. This one it deletes by itself once it is merged, whenever you call `/orchestra:do begin` or `/orchestra:do end`: on the server as soon as its pull request is merged, also while the session is still open, and on this computer once the session has ended too. Work that GitHub merged as one new commit it knows as merged only where GitHub's program `gh` is installed and signed in, so without `gh` delete such a branch yourself |
| `sessions[].beganAt` | text or `null` | The commit the session began at |
| `sessions[].carried` | a list of texts or `null` | The files with changes of yours that were in no commit and came along on the session's branch |
| `sessions[].sweptAt` | a time or `null` | When the session's working files were deleted |
| `sessions[].mayUseCredits` | true, false or `null` | Whether you said yes to usage credits for this session, so that a stop of 100 holds nothing |
| `sessions[].nextStage` | text or `null` | What the next stage of the work builds, where a work goes in stages and Claude named one as this session ended. The next `/orchestra:start` in the folder names it, also in a new conversation, and the work goes on under the same name. Where you no longer want that stage, `end` takes the field out |
| `away` | an object or `null` | That you are away. `null` while you are not |
| `away.since` | a time | Since when |
| `away.told` | a list of texts or `null` | Which notifications you had since: `waits` where everything waits for you, `limit` where your five-hour limit stopped the work, `week` at the week's stop, `ended` at the session's end |

A work in its first session:

```json
{
  "format": 1,
  "name": "shop",
  "kind": "build",
  "workspace": "C:/Users/ada/shop",
  "remote": null,
  "pluginVersion": "1.0.0",
  "createdAt": "2026-01-02T03:04:05+01:00",
  "confirmed": "2026-01-02T03:04:05+01:00",
  "end": null,
  "sessions": [
    {
      "number": 1,
      "name": "shop-1",
      "branch": null,
      "base": null,
      "conversations": [
        {
          "id": "0b6f2c1e-58d4-4c53-9a0e-3f1d2b7c9a10",
          "title": null,
          "since": "2026-01-02T03:04:05+01:00"
        }
      ],
      "start": "2026-01-02T03:04:05+01:00",
      "end": null,
      "way": "thorough",
      "wayReason": null,
      "stoppedAt": null
    }
  ]
}
```

### `<work>/rulings.jsonl`

| Field | Takes | What it holds |
| --- | --- | --- |
| `number` | a whole number, 1 or more | Its number. Never give one a second time |
| `at` | a time | When you answered, or, for an answer given before the work was open, when it was opened |
| `session` | text | The session in which you did |
| `question` | text or `null` | What you were asked |
| `options` | a list of texts | What you could choose from |
| `recommended` | text or `null` | What was recommended |
| `answer` | text | Your answer in your own words |
| `reach` | one of `question`, `session`, `work` | How far it counts: for this question, this session or this work |
| `source` | one of `dialog`, `chat`, `page` | Where you gave it |
| `withdraws` | a whole number, 1 or more, or `null` | The number of the earlier answer that this one takes back |
| `sets` | an object or `null` | The settings it gives a value, as in `my-settings.json`. Orchestra takes a value from here and never from your words |
| `note` | text or `null` | What was said beside the question or the answer |
| `replaces` | a whole number, 1 or more, or `null` | The number of an earlier answer on the same matter, which then counts no more |
| `page` | text or `null` | With an answer from a page: the page's name |
| `round` | a whole number, 1 or more, or `null` | With such an answer: which time the page was given out |
| `item` | a whole number, 1 or more, or `null` | With such an answer: the number of the question on the page |
| `marked` | true, false or `null` | With such an answer: whether you marked it on the page |

### `<work>/asked/<page>.json`

| Field | Takes | What it holds |
| --- | --- | --- |
| `format` | `1` | The form of this file. Leave it |
| `page` | text | The page's name |
| `session` | text | The session that gave it out |
| `link` | text or `null` | Its link, where it was published |
| `rounds` | a list | Each time it was given out, the oldest first |
| `rounds[].round` | a whole number, 1 or more | Which time |
| `rounds[].at` | a time | When |
| `rounds[].state` | one of `waiting`, `answered`, `replaced` | Whether it waits for your answers, has them, or a later one took its place |
| `rounds[].ruling` | a whole number, 1 or more, or `null` | The number of your answer in the chat, in `rulings.jsonl`, by which the page counts as answered |
| `rounds[].items` | a list | What the page asked, each with its number, and each picture by the path of its file and its SHA-256 in `sha256`. The pictures themselves are not kept here, and what looks like a secret is taken out |

### `<work>/log/<k>.jsonl`

| Field | Takes | What it holds |
| --- | --- | --- |
| `at` | a time | When it happened |
| `kind` | text | What happened, such as `opened`, `wentOn` or `fault` |
| `session` | text | The name of the session |
| `conversation` | text | The id of the conversation |

Each kind has more fields of its own. Leave them as they are. Where the list names the fields of a kind,
orchestra reads them again, and a line of that kind that lacks one counts as damaged. These are the kinds:

- `opened`: a session began.
- `wentOn`: another conversation went on with it, or a further wish came into it, where `operation` is `open`.
- `configured`: a setting was changed, or the level at which the session's work is checked. Then `way` is the level from
  there on, and `wayReason` the reason.
- `overridden`: a refusal was passed once, with the reason.
- `refused`: a call was refused.
- `fault`: something in orchestra itself broke.
- `usage`: how much of the weekly limit is used. The line at a session's start and the one at its end hold three
  fields more: `when`, which is `start` or `end`, `agents`, the number of agents sent out, and `stop`, the share at
  which no new agent starts.
- `reported`: an agent gave its answer.
- `ended`: an agent failed or was stopped.
- `messaged`: a message started an agent again that had ended. `agent` is the agent's name, and `round` the round it
  began.
- `stopped`: you stopped the agents, or let them finish.
- `stopLifted`: you went on after a stop.
- `treeMade`: an agent got its own copy of the project. `agentId` is Claude Code's id of the agent, `path` the
  copy's folder, `branch` its branch, and `commit` the commit it began at, or `null`. `isOurs` is `true` where
  orchestra made the copy and `false` where Claude Code did.
- `discarded`: an agent's work was put aside. `agent` is the agent's name, `branches` each branch that was kept,
  with its name as `branch` and its last commit as `tip`, and `reason` says why.
- `gateRan`: the project's own check ran. `commit` is the commit it ran on, and `commands` each command that ran,
  with its `command`, its `exitCode`, or `null`, its `seconds`, and the path of its output as `output`. `notRun`
  names each command that was due beside them and that you had not allowed to run. Where none ran there is no line.
- `swept`: working files of ended sessions, or branches of discarded work, were deleted. `sessions` names the
  sessions and `branches` the branches. A `begin` that found several works and took none deletes them too and
  writes no line; `sweptAt` in `work.json` holds the date.
- `heldPrompt`: Claude Code would have asked for your permission while you were away, so the call was refused. `tool`
  is the tool, `about` what the call was about, and `agent` the agent's name, or `null` for Claude itself.
- `away`: you went away or came back. `isOn` is `true` where you went.
- `ending`: you answered a question that the end of a session asked, or said that the whole work ends. `step` names
  which of them, and `words` holds what you said.

Orchestra refuses an agent a change outside its own places. For the agent's shell commands this fence
is a reminder that stops the common mistake at the moment it is made; it is no security boundary.

### `<work>/ledger/<k>.jsonl`

An entry begins with a line whose `event` is `open`. It stays open until a line with the same `id` and the
`event` `close`. A line with `change` gives its `id`, its time and the fields that are different from then
on. It can give a field another value and not empty it: with `null` the field keeps what it held. So an
entry that is to wait for nothing any more is closed, and a new one is opened without a `trigger`. Three
fields are the exception: `null` in `askedAt` takes the time off, in `class` the class and in `ruling` the
number.
While one line of the ledger cannot be read, no new entry is opened in the work, since that line may hold
the highest number.

| Field | Takes | What it holds |
| --- | --- | --- |
| `id` | text of the form L-7 | The entry's id. One entry has it on all its lines, and no other entry ever gets it |
| `at` | a time | When the line was written |
| `event` | one of `open`, `change`, `close` | What the line does |
| `kind` | text or `null` | On `open` it is needed: what sort of entry it is, such as `action`, `step`, `upstream`, `question`, or `dispatch` and `message` for an agent's start or a message held back. An earlier version also wrote `finding`, for what an agent found |
| `text` | text or `null` | On `open` it is needed: what is to be done |
| `holder` | text or `null` | On `open` it is needed: who has to do it, as `coordinator` for Claude, `person` for you, or somebody outside |
| `trigger` | text or `null` | What the entry waits for: `slot`, for room among the agents that run at once; `go-on`, for you to lift a stop; `reset`, for the week to let new agents start; `reported:NAME`, for an agent's answer |
| `agent` | text or `null` | With `dispatch` and `message`: the agent whose start or message is held back. With `question`: the agent that asked |
| `options` | a list of texts or `null` | With a question to you: what you can choose from |
| `recommended` | text or `null` | With such a question: what is recommended |
| `note` | text or `null` | With such a question: what to know before you answer |
| `askedAt` | a time or `null` | With such a question: when it was put to you. In a line with `change`, `null` takes the time off |
| `class` | one of `important`, `minor`, `optional`, or `null` | With a finding of an earlier version: how much it matters. In a line with `change`, `null` takes the class off |
| `ruling` | a whole number, 1 or more, or `null` | With such a finding: the number of your answer by which it stays open. In a line with `change`, `null` takes the number off |
| `how` | text or `null` | On `close` it is needed: how the entry ended. What Claude closes with `settle` ends as `fixed`, `not a defect`, `moot`, which is that it no longer matters, or `ruled`, which is that you decided it. Orchestra itself also writes `answered` for a question that has its answer, `started` for a start or a message held back that has gone out since, and `not sent` for a question whose message did not go through |
| `evidence` | text or `null` | On `close` it is needed: what shows it |

An entry that was opened and closed:

```json
{ "id": "L-7", "at": "2026-01-02T03:04:05+01:00", "event": "open", "kind": "step", "text": "Renew the certificate", "holder": "person" }
{ "id": "L-7", "at": "2026-01-03T09:00:00+01:00", "event": "close", "how": "fixed", "evidence": "The site opens without a warning" }
```

### `<work>/agents/<NAME>.json`

Each time orchestra writes the record anew it leaves out every field from `agentId` on that is `null`, so such a
field can be missing, and a missing field means `null`.

| Field | Takes | What it holds |
| --- | --- | --- |
| `name` | text | The agent's name |
| `session` | text | The name of the session that sent it out |
| `state` | one of `dispatched`, `running`, `reported`, `ended`, `failed`, `stopped` | How far it is. With `running`, orchestra asks before another conversation takes the folder, if the last line of the log is less than an hour old. A conversation that goes on with the session sets `dispatched` and `running` to `stopped` where the agent no longer runs |
| `report` | text or `null` | The path of the page of its last report, `null` while there is none |
| `agentId` | text or `null` | Claude Code's id of it |
| `type` | text or `null` | The type of agent |
| `job` | text or `null` | What it was sent out for |
| `item` | text or `null` | The session whose work it checks |
| `model` | text or `null` | The model it runs on |
| `effort` | text, a number or `null` | How much effort the model gives: a word such as `high`, or a number |
| `tree` | text or `null` | The folder of its own copy of the project |
| `branch` | text or `null` | The branch it works on |
| `rounds` | a whole number, 0 or more, or `null` | The number of its rounds: 1 from its dispatch, and one more at each message that starts it again after it has ended |
| `dispatchedAt` | a time or `null` | When it was sent out |
| `lastEventAt` | a time or `null` | When something was last heard of it, as of the last time orchestra wrote the record for another reason. Its requests after the first change no file |
| `created` | a list or `null` | What was made for it: `{ "kind": "tree", "path": ..., "commit": ... }` for its copy, with the commit it began at |
| `succeeds` | text or `null` | The agent in whose place it goes on |
| `keptAt` | a time or `null` | When you said to keep its copy of the project |
| `use` | a number or `null` | How much of your weekly limit it took so far, in the unit Claude Code reckons in. Orchestra compares two of them and shows none |
| `tokens` | a number or `null` | How long its conversation was as it last ended, in tokens. By it orchestra judges whether a new agent costs less than waking this one |

### `<work>/reports/<NAME>.<round>.json`

The agent's last message of the round as it gave it, with each key and token taken out. Every reader finds it by the file's
name, which is its `name` and its `round`.

| Field | Takes | What it holds |
| --- | --- | --- |
| `name` | text | The agent's name |
| `round` | a whole number, 1 or more | The round |
| `at` | a time | When the round ended |
| `commit` | text or `null` | The commit it looked at |
| `unstructured` | text or `null` | The message |

### `<work>/<session>/scratch/agent-<id>/set-up.json`

This one lies under the cache root.

| Field | Takes | What it holds |
| --- | --- | --- |
| `files` | a list | The files the project's set-up command left in the agent's copy that Git does not ignore |
| `files[].path` | text | The path in the copy |
| `files[].isNew` | true or false | Whether the command made the file. `false` for a file of the project's that it changed |
| `files[].size` | a number | Its size in bytes, 0 for a link and for a file the command deleted |
| `files[].mtimeMs` | a number | When it was last changed, in milliseconds since 1970, 0 for a link and for a file the command deleted |
