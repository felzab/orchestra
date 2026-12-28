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

Where no other work waits in the new folder, open it and type `/orchestra:start`: it asks whether this folder is the
one of an unfinished work whose folder is gone, and your yes changes all that follows. Otherwise, by hand:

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
2. Where the work has a `plan.json` that names the session, set the session's `state` there to `ended`.
3. Where a session there is still `planned`, write what it has to know into `notes/<session>.md`, named as the session that
   ends. Its form is free.
4. Where none is, the whole work ends. In `work.json` write
   `{ "at": "2026-01-02T03:04:05+01:00", "how": "done" }` in place of `null` as the `end` outside that list, with
   `stopped` for `done` where you end the work before all of it is built. Read `ledger/` first: no later start shows what
   is still open there.
5. Where such a work has no `plan.json` and a further stage of it is still to be built, write what that stage builds as
   `nextStage` into the session. Where you no longer want it, take that field out.

[`end`](commands.md#end) holds the whole recipe. Once orchestra loads again, `/orchestra:start` goes on with a work that has
not ended: it reads the note and shows Claude each line of `byhand.md`, which Claude enters where it belongs.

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
| `waiting/<workspace>/<work>-<id>.json` | [One open entry](#waitingworkspacework-idjson) of a work that has ended | Orchestra, as the last session of a work ends, for each finding, step, fault of a dependency and question to you that is still open, and when a note of yours on a page asks back about such a question | When you answer it on a page, when Claude closes it with `settle`, as the work ends where it was closed after an end that broke off, when you remove the work, or when you delete it, because it is done |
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
| `<work>/plan.json` | [The plan](#workplanjson): the sessions the work is cut into, and the items agents are sent out for | Orchestra, at Claude's calls `plan`, `amend`, `settle` and `prove`, and as sessions begin and end and work lands |
| `<work>/request.md` | What you asked for, in your words: each sentence on a line of its own behind its number and a full stop. What you add later stands below under a heading with its date and goes on counting. Keep the numbers, since other files name them | Orchestra |
| `<work>/byhand.md` | What was done by hand [while a part of orchestra was broken](#where-orchestra-does-not-load), one thing on each line: `- <time> · <operation> · <what was done> · <evidence>` | You or Claude. Each `/orchestra:do begin` shows the lines and leaves them there. Claude enters each one by its own operation, and takes it out of the file once it is entered or you said no to it |
| `<work>/rulings.jsonl` | [Your answers](#workrulingsjsonl), one on each line | Orchestra, at each answer you give Claude in a dialog, when your answers from a page come, and where Claude records what you said in the chat. Something in it that looks like a secret is taken out first |
| `<work>/amendments.jsonl` | [Where the work left the plan](#workamendmentsjsonl), one change on each line | Orchestra, at Claude's `amend` call |
| `<work>/log/<k>.jsonl` | [What happened](#worklogkjsonl), one thing on each line. A file that has reached 1 MiB takes no more lines, and the next number begins | Orchestra |
| `<work>/ledger/<k>.jsonl` | [What is open and what was closed](#workledgerkjsonl), one step on each line, in files as the log's | Orchestra, where an agent's question, its start or a message to it waits, for each file a writer changes, at Claude's `judge` call for what an agent's report leaves open, and for what Claude enters with `settle`: a finding, an action, a step, a fault of a dependency or a question to you |
| `<work>/agents/<NAME>.json` | [One agent](#workagentsnamejson) and how far it is | Orchestra, from the agent's dispatch on |
| `<work>/briefs/<NAME>.md` | The order an agent was given. The agent's name is taken once the file stands, and the start of an agent of that name reads it | Orchestra, at each call that gives out an order, such as Claude's `brief` or `review`, and as an agent goes out that checks a work without a plan. Where nobody had started on it and Claude takes it back with `discard`, a line above it says when and why, and it is an order no more |
| `<work>/messages/<NAME>.md` | The messages between the coordinator and an agent. Each stands below a heading `## <time> · round <n> · <who> to <whom>`, as it was sent, between two fences of backticks, and a line below it says where it was not delivered | Orchestra, at each such message |
| `<work>/reports/<NAME>.<round>.json` | [What an agent reported in one round](#workreportsnameroundjson), as data | Orchestra, at the agent's `report` call. Where the agent ended its round without one, orchestra writes it at that end, with the agent's last text filed as it stands |
| `<work>/reports/<NAME>.<round>.md` | The same report as a page to read | Orchestra, from the data, each time it writes that file. A change made by hand to the data is not shown here |
| `<work>/asked/<page>.json` | [What a page that put decisions to you asked](#workaskedpagejson), each time it was given out | Orchestra, at each `show` call that builds a page, at the one that hands over the page's link, and when your answers come |
| `<work>/design/` | The design documents of the work, as Markdown | Claude, from the drafts its agents write in a session that plans |
| `<work>/specs/<session>.md` | What one planned session has to build | Claude, as for `design/` |
| `<work>/notes/<session>.md` | The one short note a session leaves for the next, at most 6,000 bytes | Orchestra, from what was noted, at each `/orchestra:do end` of a session behind which another is planned. A change made by hand is written over at the next such call |
| `<work>/answer.md`, or another file Claude made there | The answer to your question, or notes and trials for the work, as whoever checked it could read them | Claude |
| `<work>/handbacks/<session>.md` | The closing message of a session with everything in detail, as it stood when the session ended. In the chat you get the short version | Orchestra, as the session ends |

The files that end in `.md` are plain text. But for the forms named above nothing in them can break:
edit them as you like.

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
| `<work>/<session>/scratch/<NAME>/` | The working files of an agent | The agent itself, which orchestra lets write there, and orchestra, where a file changed while the agent's work was merged: a patch keeps that change | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/scratch/agent-<id>/set-up.txt` | The project's set-up command, what became of it, and the last 40 lines it printed in an agent's own copy of the project | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it. While the agent's copy of the project stands, it stays |
| `<work>/<session>/scratch/agent-<id>/set-up.json` | [What that command left](#worksessionscratchagent-idset-upjson) in the copy that Git does not ignore, so that it is not taken for the agent's work | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it. While the agent's copy of the project stands, it stays |
| `<work>/<session>/captures/` | Pictures of the pages Claude looked at | Orchestra, for each page Claude has rendered | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/pages/` | The pages that put decisions to you, with their pictures, where Claude Code names no scratchpad folder for the session | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/gate/` | What the project's own check and the steps of a landing printed, one file for each command that ran. The name of a step's file begins with the agent's name. More than a million characters go on in a second file, which has `.2.txt` behind the first one's name, then in `.3.txt` and so on | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/undo/<commit>/` | The copy of the project in which `undo` makes its Git commit | Orchestra | At the end of the same `/orchestra:do undo`. One that a crash left goes at the next undo of the same landing, or with the session's other working files |
| `<work>/<session>/review/<stage>-<n>/` | What the readers of one stage of the review read: the project as it was at the commit they read, what changed as one file, what changed with each fix and what its reader is asked, and for each reader in short what was found and decided so far. `<stage>` is `slice`, `whole`, `exercise` or `final`, and `<n>` counts over the session | Orchestra | The copy of the project when the stage is closed, and the rest with the session's other working files |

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
| `holder` | text | Who has to do it. `nobody` stands with a finding that an agent met beside its task and Claude left as it is, since it lies outside what you asked for |
| `trigger` | text or `null` | What it waits for |
| `agent` | text or `null` | The agent whose start or message is held back, or that asked the question |
| `options` | a list of texts or `null` | With a question to you: what you can choose from |
| `recommended` | text or `null` | With such a question: what is recommended |
| `leaves` | text or `null` | With such a question about a finding: the choice by which the finding stays as it is. Where you take it, the entry is a finding again and stays open as yours |
| `about` | a list of texts or `null` | With a question on another round of fixes: the ids of the findings it is about |
| `calls` | a list of texts or `null` | With such a question: the calls that were held back until you answer, each once |
| `note` | text or `null` | With such a question: what to know before you answer. With the last step of a requirement: the ruling that leaves it with you |
| `askedAt` | a time or `null` | With such a question: when it was put to you |
| `class` | one of `important`, `minor`, `optional`, or `null` | With a finding: how much it matters |
| `classBy` | text or `null` | With a finding whose class was changed: by whom. A check stands there with its round, such as `S1-CHECK 1`, and the agent that found it with the place in its later report, such as `S1-BUILD 2 F3`. `coordinator` is Claude, which only makes it higher. Where it is missing, the class is that of whoever found it |
| `harm` | text or `null` | With a finding: what goes wrong |
| `likelihood` | text or `null` | With a finding: how likely that is |
| `proof` | text or `null` | With a finding: what shows it |
| `stage` | one of `slice`, `whole`, `exercise`, `final`, or `null` | With a finding: the stage of the review that found it |
| `ruling` | a whole number, 1 or more, or `null` | With a finding: the number of your answer by which it stays open |
| `requirement` | text of the form REQ-7, or `null` | With a finding: the requirement it touches. With a step: the requirement that was handed on to its holder, or whose last step you make yourself |
| `repair` | a whole number or `null` | With a finding that is not important: in which of the repairs before the end it is mended. What the first brings is mended in the second, and nobody reads that |
| `item` | text of the form S7, or `null` | With a finding: the item of the plan that mends it. The next landing of that item whose work began after that closes the finding. In a line with `change`, `null` takes the item off |
| `mendedAs` | text or `null` | With a finding: what Claude decided is made in place of what the finding asks for |
| `from` | text or `null` | Where the entry came from: the agent, its round, and the finding, the requirement or the place in `besides`, such as `S1-BUILD 1 F3`, `S1-BUILD 1 REQ-7` or `S1-BUILD 1 B2` |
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
| `type` | text | The type of agent, such as `orchestra:writer` |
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
| `kind` | one of `build`, `research`, `question`, `review`, `plan` | The sort of result you asked for |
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
| `sessions[].stages` | a list or `null` | Each time its work was given to readers |
| `sessions[].stages[].stage` | one of `slice`, `whole`, `exercise`, `final` | What was read: one piece of work, everything the session changed, the finished thing in use, or the whole work at its end |
| `sessions[].stages[].number` | a whole number, 1 or more | Its number among those of its kind in the session |
| `sessions[].stages[].item` | text of the form S7 | The item of the plan it is about |
| `sessions[].stages[].commit` | text or `null` | The commit that was read |
| `sessions[].stages[].base` | text or `null` | The commit before the first change that was read |
| `sessions[].stages[].tree` | one of `worktree`, `copy`, or `null` | What orchestra made for the readers: a checkout of the commit, a copy of the files, or nothing |
| `sessions[].stages[].readers` | a list of texts | The names of the agents that were to read it |
| `sessions[].stages[].further` | a list or `null` | Which of them read what another one had left unread |
| `sessions[].stages[].further[].name` | text | The name of the agent that read it |
| `sessions[].stages[].further[].of` | text | The name of the agent that had left it |
| `sessions[].stages[].fixes` | a whole number or `null` | How many times a reader was asked to read a fix |
| `sessions[].stages[].endedAt` | a time or `null` | When it was closed |
| `sessions[].nextStage` | text or `null` | What the next stage of the work builds, where a work without a plan goes in stages and Claude named one as this session ended. The next `/orchestra:start` in the folder names it, also in a new conversation, and the work goes on under the same name. Where you no longer want that stage, `end` takes the field out |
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

### `<work>/plan.json`

Each precondition has a `command`, a `requirement` or both.

| Field | Takes | What it holds |
| --- | --- | --- |
| `format` | `1` | The form of this file. Leave it |
| `sessions` | a list | The sessions the work is cut into, in their order |
| `sessions[].number` | a whole number, 1 or more | Its number |
| `sessions[].name` | text | Its name: `<work>-plan` for the session that plans, and `<work>-1`, `<work>-2` and so on for the others. Orchestra opens none with another name |
| `sessions[].state` | one of `planned`, `running`, `ended`, `dropped` | How far it is |
| `sessions[].specification` | text or `null` | The path, inside the work's folder, of what it has to build. `null` for a session behind the first until it is about to begin |
| `sessions[].preconditions` | a list | What has to hold before it begins |
| `sessions[].preconditions[].text` | text | The condition in words |
| `sessions[].preconditions[].command` | a list of texts, at least one, or `null` | The command that checks it, as a program and its arguments: `["node", "check.js"]`. `/orchestra:do begin` shows the command and does not run it. Claude runs it in the shell, where your permission rules count, and the condition holds where it ends with exit code 0 |
| `sessions[].preconditions[].requirement` | text or `null` | The id of a requirement that has to be met |
| `sessions[].builds` | text or `null` | What it builds, in one sentence |
| `sessions[].buys` | text or `null` | What that buys you, in one sentence |
| `sessions[].costs` | text or `null` | What it costs, in one sentence |
| `requirements` | a list or `null` | Each requirement of the work once |
| `requirements[].id` | text of the form REQ-7 | Its id. Never give one a second time |
| `requirements[].statement` | text | What has to hold |
| `requirements[].source` | text | Where it comes from: `sentence 3` of `request.md` or `ruling 2`, several with a comma between them, and last or alone `derived: ` with what it follows from |
| `requirements[].proof` | text | What shows that it holds |
| `requirements[].kind` | one of `test`, `command`, `driven`, `evaluation`, `reading`, `look` | What sort of proof that is: a test, a command, a run of the finished thing, an evaluation, somebody's reading, or your own look |
| `requirements[].needs` | a list of texts or `null` | The ids of the requirements it needs |
| `requirements[].session` | text or `null` | The name of the session that has to meet it |
| `requirements[].carried` | an object or `null` | That it was handed on and is not met here |
| `requirements[].carried.holder` | text | Who has it now |
| `requirements[].carried.ruling` | a whole number, 1 or more, or `null` | The number of your answer that says so |
| `requirements[].carried.unmet` | text or `null` | What `landed` of its item held as it was handed on, where it was known not to be met. It counts as open while `landed` holds the same |
| `requirements[].dropped` | an object or `null` | That it was given up |
| `requirements[].dropped.ruling` | a whole number, 1 or more | The number of your answer that says so |
| `requirements[].notBuilt` | text of the form AM-7, or `null` | The change in `amendments.jsonl` that says it is not built |
| `requirements[].evidence` | a list or `null` | What `prove` was given to show that it holds. An amendment that gives a new `statement` or `proof` empties it. Where it was handed on as not met, what had shown it to hold on that landing goes. Nothing else takes anything off it |
| `requirements[].evidence[].at` | a time | When |
| `requirements[].evidence[].kind` | one of `test`, `command`, `driven`, `evaluation`, `reading`, `look` | What sort of proof it was |
| `requirements[].evidence[].what` | text | The command, or the place that was read |
| `requirements[].evidence[].result` | text | The exit code, or what was read there |
| `requirements[].evidence[].commit` | text or `null` | The commit it was shown on, where one was asked for |
| `requirements[].evidence[].landing` | text or `null` | What `landed` of its item held then. The evidence counts only while it holds the same |
| `items` | a list or `null` | The pieces of work an agent is sent out for |
| `items[].id` | text of the form S7 | Its id. Never give one a second time |
| `items[].title` | text | Its title |
| `items[].paths` | a list of texts | The files it changes. `brief` refuses an order that changes one outside the project's folder and the work's `design/` and `specs/` |
| `items[].requirements` | a list of texts | The ids of its requirements |
| `items[].premises` | a list | What it takes as given |
| `items[].premises[].claim` | text | The claim |
| `items[].premises[].source` | text | Where it can be checked |
| `items[].landed` | text or `null` | The commit that brought its work into the session's branch, `null` until then and once that was undone |
| `items[].after` | a list of texts or `null` | The ids of the items that have to land before it begins, or whose study has to be done |
| `items[].dropped` | text or `null` | Why it was given up |
| `items[].stage` | one of `slice`, `whole`, `exercise`, `final`, or `null` | That it is no piece of work but a stage of the review |
| `items[].tier` | `high`, `false` or `null` | Whether a mistake in it could do real harm that nobody would see in time or that could not be undone, `null` where nobody said |
| `items[].face` | true, false or `null` | Whether a person sees what it changes, `null` where nobody said |
| `items[].flows` | a list of texts or `null` | The names of the ways through the finished thing that it touches |
| `context` | a list or `null` | What asks for nothing and only explains: a sentence of `request.md` by its number, and an answer of yours as `ruling 2` |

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

### `<work>/amendments.jsonl`

| Field | Takes | What it holds |
| --- | --- | --- |
| `id` | text of the form AM-7 | Its id |
| `at` | a time | When it was decided |
| `changes` | a list | One entry for each requirement the same reason changes |
| `changes[].requirement` | text of the form REQ-7 | The requirement |
| `changes[].planned` | an object or `null` | What was planned, `null` where it is new |
| `changes[].planned.statement` | text | What had to hold |
| `changes[].planned.proof` | text | What was to show it |
| `changes[].built` | an object or `null` | What is built instead, `null` where nothing is |
| `changes[].built.statement` | text | What holds |
| `changes[].built.proof` | text | What shows it |
| `changes[].added` | true, false or `null` | Whether it is new |
| `changes[].notBuilt` | true, false or `null` | Whether it is not built |
| `changes[].dropped` | true, false or `null` | Whether it was given up |
| `reason` | text | Why |
| `evidence` | text | What shows it |
| `decidedBy` | text | Who decided |
| `ruling` | a whole number, 1 or more, or `null` | The number of your answer, where you were asked |
| `specificationLines` | a list of texts | The lines of the specification that changed with it |
| `costOfReversal` | text | What going back would cost |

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
- `unchecked`: you switched the refusals off or on again, or a call went on past one while they were off.
- `refused`: a call was refused.
- `fault`: something in orchestra itself broke.
- `usage`: how much of the weekly limit is used. The line at a session's start and the one at its end hold three
  fields more: `when`, which is `start` or `end`, `agents`, the number of agents sent out, and `stop`, the share at
  which no new agent starts.
- `reported`: an agent filed its report.
- `sentBack`: an agent was sent back to file its report.
- `ended`: an agent ended without a report, failed or was stopped.
- `messaged`: a message started an agent again that had ended. `agent` is the agent's name, and `round` the round it
  began.
- `stopped`: you stopped the agents, or let them finish.
- `stopLifted`: you went on after a stop.
- `treeMade`: an agent got its own copy of the project. `agentId` is Claude Code's id of the agent, `path` the
  copy's folder, `branch` its branch, and `commit` the commit it began at, or `null`. `isOurs` is `true` where
  orchestra made the copy and `false` where Claude Code did.
- `landed`: an agent's work came into the session's branch. `agent` is the agent's name, or `null` for a change Claude
  made itself, `commit` the new commit,
  `item` the item of the plan, or `null`, `paths` the changed files, and `steps` each step that ran, with its
  `command` and its `exitCode`. A change Claude made itself has a line for each of its commits, and no steps there,
  since they run once the line is written.
- `notLanded`: a landing was begun and did not go through, as at a conflict or a step of the project that failed.
  `agent` is whose work it was.
- `undone`: a landing was taken back. `landing` is the commit taken back, and `revert` the new one that does it.
  Several commits of one change that Claude made itself go together, each with a line of its own and the same `revert`.
- `discarded`: an agent's work was put aside. `agent` is the agent's name, `branches` each branch that was kept,
  with its name as `branch` and its last commit as `tip`, and `reason` says why.
- `gateRan`: the project's own check ran. `commit` is the commit it ran on, and `commands` each command that ran,
  with its `command`, its `exitCode`, or `null`, its `seconds`, and the path of its output as `output`. `notRun`
  names each command that was due beside them and that you had not allowed to run. Where none ran there is no line.
- `changedOutside`: files of the project's folder or of the work's own changed while agents worked, and not by
  orchestra. `paths` is each file's whole path, and `agents` the names of the agents that worked then. Where a
  submodule moved to another commit and no file in it is changed beside that, its folder is named. A file that
  Git ignores is not watched.
- `swept`: working files of ended sessions, or branches of discarded work, were deleted. `sessions` names the
  sessions and `branches` the branches. A `begin` that found several works and took none deletes them too and
  writes no line; `sweptAt` in `work.json` holds the date.
- `ownEdit`: Claude set out to change a file of the project, or a document in the work's `design/` or `specs/`,
  itself and not through an agent. `path` is the file's whole path. Orchestra writes the line right before the
  change, so that no line `changedOutside` names that file. A change by a shell command gets none.
- `heldPrompt`: Claude Code would have asked for your permission while you were away, so the call was refused. `tool`
  is the tool, `about` what the call was about, and `agent` the agent's name, or `null` for Claude itself.
- `away`: you went away or came back. `isOn` is `true` where you went.
- `judged`: Claude judged an agent's report. `agent` is the agent's name, `round` its round, `verdict` is `accepted` or
  `sent-back`, and `reason` says why, or is `null`.
- `noted`: something for the note a session leaves. `number` counts over the whole work, `note` is `most-important`,
  `mishap`, `rejected`, `by-hand` or `unasked`, `text` is the note itself, and `replaces` the number of an earlier one
  that it takes the place of. A `mishap` also holds `mechanism`, `cost` and `rule`: how it came about, what it cost and
  the rule it leaves, and may hold `job`, the kind of work it came with. A `rejected` holds `reason` and `reopenedBy`: why the way was not taken and what would reopen it.
- `ending`: you answered a question that the end of a session asked, or said that the whole work ends. `step` names
  which of them, and `words` holds what you said.
- `counted`: the first time the session's work was reckoned. `minutes` is the time its agents were expected to take,
  `agents` how many were still needed, and `parts` how many items of the plan were open. The next session uses it to
  tell a better end. `minutes` counts one round of repairs, and an agent whose job was never measured like similar ones.
- `toldEnd`: you or Claude were told when the session's work would be done, for the first time or because something of it
  was new. `end` is that time, and `parts` how many parts the plan had then. `as` lists what was said with it: `gone`
  that this time no longer holds, `least` that the work takes at least until then, `anyMoment` that it is due any moment,
  `paused` that it pauses at your weekly stop before that time, and `week` what it takes of your week. With `noneLeft`
  you were told that no further agent is planned: `end` is when, and `agents` how many the plan called for in all. The
  ending compares the first line that named a time of the clock with the real end, unless a script started the work, and
  every conversation goes by the last line.
- `weekFull`: Claude was told that the work will probably not fit into your week. `stop` is your weekly stop
  then, and `hasExtra` whether extra usage was on. The first such line of a session in each week is written once
  at least two parts are still to begin, so that you can be asked which comes first.
- `savings`: a reading of the plan for savings became due. `why` is `plan` where the plan was first whole, `grown` where
  it has grown since, and `typed` where you typed the command. `agents` is how many agents were planned then. With
  `firstWriter` none became due: it holds how many were planned when the first of them went out to write.
- `waste`: orchestra named a sign that the work takes more than it needs. `sign` is `dear` where the agents of one
  `job` take twice what they took in the session before, and `grown` where the plan has grown. `parts` is how many
  items the session had in the plan then. With `firstLook` none was named: it holds how many stood when orchestra first looked.

Orchestra refuses an agent a change outside its own places. For the agent's shell commands this fence
is a reminder that stops the common mistake at the moment it is made; it is no security boundary.
Where it misses a change to the project's folder or to the work's own, a line `changedOutside` names the file.

### `<work>/ledger/<k>.jsonl`

An entry begins with a line whose `event` is `open`. It stays open until a line with the same `id` and the
`event` `close`. A line with `change` gives its `id`, its time and the fields that are different from then
on. It can give a field another value and not empty it: with `null` the field keeps what it held. So an
entry that is to wait for nothing any more is closed, and a new one is opened without a `trigger`. Six
fields are the exception: `null` in `askedAt` takes the time off, in `leaves` the choice, in `class` the
class, in `item` the item, in `mendedAs` the sentence and in `ruling` the number.
While one line of the ledger cannot be read, no new entry is opened in the work, since that line may hold
the highest number.

| Field | Takes | What it holds |
| --- | --- | --- |
| `id` | text of the form L-7 | The entry's id. One entry has it on all its lines, and no other entry ever gets it |
| `at` | a time | When the line was written |
| `event` | one of `open`, `change`, `close` | What the line does |
| `kind` | text or `null` | On `open` it is needed: what sort of entry it is, such as `finding`, `action`, `step`, `upstream`, `question`, `dispatch` and `message` for an agent's start or a message held back, or `claim` for a file an agent writes |
| `text` | text or `null` | On `open` it is needed: what is to be done. With `claim`: the path of the file, from the top of the repository |
| `holder` | text or `null` | On `open` it is needed: who has to do it, as `coordinator` for Claude, `person` for you, or an agent's name. `nobody` stands with a finding that an agent met beside its task and Claude left as it is, since it lies outside what you asked for. With `claim`: the agent that holds the file |
| `trigger` | text or `null` | What the entry waits for: `slot`, for room among the agents that run at once; `go-on`, for you to lift a stop; `reset`, for the week to let new agents start; `rounds`, for your answer on another round of fixes; `landed:S7`, for the landing of an item of the plan, or its study; `reported:NAME`, for an agent's report. With an agent's name behind `landed:` the start of an agent waits for that one's work |
| `agent` | text or `null` | With `dispatch` and `message`: the agent whose start or message is held back. With `question`: the agent that asked |
| `options` | a list of texts or `null` | With a question to you: what you can choose from |
| `recommended` | text or `null` | With such a question: what is recommended |
| `leaves` | text or `null` | With such a question about a finding: the choice by which the finding stays as it is. Where you take it, the entry is a finding again and stays open as yours. In a line with `change`, `null` takes the choice off |
| `about` | a list of texts or `null` | With a question on another round of fixes: the ids of the findings it is about |
| `calls` | a list of texts or `null` | With such a question: the calls that were held back until you answer, each once |
| `note` | text or `null` | With such a question: what to know before you answer. With the last step of a requirement: the ruling that leaves it with you |
| `askedAt` | a time or `null` | With such a question: when it was put to you. In a line with `change`, `null` takes the time off |
| `class` | one of `important`, `minor`, `optional`, or `null` | With a finding: how much it matters. In a line with `change`, `null` takes the class off |
| `classBy` | text or `null` | With a finding whose class was changed: by whom. A check stands there with its round, such as `S1-CHECK 1`, and the agent that found it with the place in its later report, such as `S1-BUILD 2 F3`. `coordinator` is Claude, which only makes it higher. Where it is missing, the class is that of whoever found it |
| `harm` | text or `null` | With a finding: what goes wrong |
| `likelihood` | text or `null` | With a finding: how likely that is |
| `proof` | text or `null` | With a finding: what shows it |
| `stage` | one of `slice`, `whole`, `exercise`, `final`, or `null` | With a finding: the stage of the review that found it |
| `ruling` | a whole number, 1 or more, or `null` | With a finding: the number of your answer by which it stays open. In a line with `change`, `null` takes the number off |
| `requirement` | text of the form REQ-7, or `null` | With a finding: the requirement it touches. With a step: the requirement that was handed on to its holder, or whose last step you make yourself |
| `repair` | a whole number or `null` | With a finding that is not important: in which of the repairs before the end it is mended. What the first brings is mended in the second, and nobody reads that |
| `item` | text of the form S7, or `null` | With a finding: the item of the plan that mends it. The next landing of that item whose work began after that closes the finding. In a line with `change`, `null` takes the item off |
| `mendedAs` | text or `null` | With a finding: what Claude decided is made in place of what the finding asks for |
| `from` | text or `null` | Where the entry came from: the agent, its round, and the finding, the requirement or the place in `besides`, such as `S1-BUILD 1 F3`, `S1-BUILD 1 REQ-7` or `S1-BUILD 1 B2` |
| `how` | text or `null` | On `close` it is needed: how the entry ended. What Claude closes with `settle` ends as `fixed`, `not a defect`, `moot`, which is that it no longer matters, or `ruled`, which is that you decided it. Orchestra itself also writes `answered` for a question that has its answer, `named` for a start held back that Claude was told of, `withdrawn` for such a start whose order is gone, and `not sent` for a question whose message did not go through. With `claim` it is one of five other words. `landed` and `discarded` say what became of the agent's work, `kept` that you said to leave it as it is, `ended` that the agent ended and left no change, and `left` that another writer came to the file of an agent that no longer runs and has no work waiting |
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
| `item` | text or `null` | The item of the plan it works on |
| `model` | text or `null` | The model it runs on |
| `effort` | text, a number or `null` | How much effort the model gives: a word such as `high`, or a number |
| `tree` | text or `null` | The folder of its own copy of the project |
| `branch` | text or `null` | The branch it works on |
| `rounds` | a whole number, 0 or more, or `null` | The number of its rounds: 1 from its dispatch, and one more at each message that starts it again after it has ended. Orchestra's own message to an agent that ended without a report opens none |
| `dispatchedAt` | a time or `null` | When it was sent out |
| `lastEventAt` | a time or `null` | When something was last heard of it, as of the last time orchestra wrote the record for another reason. Its requests after the first change no file |
| `created` | a list or `null` | What was made for it: `{ "kind": "tree", "path": ..., "commit": ... }` for its copy, with the commit it began at |
| `succeeds` | text or `null` | The agent whose work it takes up |
| `isSentBack` | true, false or `null` | Whether orchestra sent it back in this round because it ended without a report |
| `isCompacted` | true, false or `null` | Whether Claude Code compacted the agent's conversation |
| `stepsBegan` | a time or `null` | When the project's own steps began in its copy for a landing. `null` once what they changed is in a commit or put back |
| `landCommits` | a list of texts or `null` | The commits orchestra itself made on its branch while landing it |
| `keptAt` | a time or `null` | When you said to keep its copy of the project |
| `use` | a number or `null` | How much of your weekly limit it took so far, in the unit Claude Code reckons in. Orchestra compares two of them and shows none |
| `tokens` | a number or `null` | How long its conversation was as it last ended, in tokens. By it orchestra judges whether a new agent costs less than waking this one |

### `<work>/reports/<NAME>.<round>.json`

An agent's report as it gave it, with each key and token taken out. Where it ended without one, the file holds its last text under `unstructured`
and the fields of a report stay out. Every reader finds a report by the file's name, which is its `name` and its
`round`.

A field below that is "needed unless `unstructured` stands" takes `null` only beside `unstructured`, and can be left
out there. In a report without `unstructured` each of them has to be there and none is `null`: a list with nothing in it
is written `[]`.

| Field | Takes | What it holds |
| --- | --- | --- |
| `name` | text | The agent's name |
| `round` | a whole number, 1 or more | The round |
| `at` | a time | When it was filed |
| `stage` | one of `slice`, `whole`, `exercise`, `final`, or `null` | The stage of the review it read for |
| `commit` | text or `null` | The commit it read |
| `status` | one of `done`, `done-with-concerns`, `needs-answer`, or `null` | Needed unless `unstructured` stands: how it ended its work |
| `summary` | text or `null` | Needed unless `unstructured` stands: its summary, at most 1,500 bytes |
| `done` | a list or `null` | Needed unless `unstructured` stands: what it did |
| `done[].what` | text | One thing it did |
| `done[].evidence` | text | What shows it |
| `requirements` | a list or `null` | Needed unless `unstructured` stands: one verdict for each requirement of its order |
| `requirements[].id` | text of the form REQ-7 | The requirement |
| `requirements[].verdict` | one of `met`, `met-in-part`, `not-met`, `built-differently`, `not-seen` | How far it is met. `met-in-part` says that something is missing in the work itself. `not-seen` says that nobody saw whether it holds, as where a step was not run |
| `requirements[].evidence` | text | What shows it |
| `findings` | a list or `null` | Needed unless `unstructured` stands: what it found wrong |
| `findings[].title` | text | The finding in a line |
| `findings[].class` | one of `important`, `minor`, `optional` | How much it matters |
| `findings[].place` | an object | Where it stands |
| `findings[].place.path` | text | The file |
| `findings[].place.symbol` | text | The name or the heading in it |
| `findings[].harm` | text | What goes wrong |
| `findings[].likelihood` | text | How likely that is |
| `findings[].repair` | text | The smallest repair |
| `findings[].proof` | text or `null` | A command or a quoted passage that shows it |
| `findings[].unproven` | true, false or `null` | Whether it stands without a proof |
| `questions` | a list of texts or `null` | Needed unless `unstructured` stands: what it asks |
| `notVerified` | a list of texts or `null` | Needed unless `unstructured` stands: what it did not check |
| `wrongInBrief` | a list of texts or `null` | Needed unless `unstructured` stands: what its order got wrong |
| `besides` | a list of texts or `null` | Needed unless `unstructured` stands: what it met beside its task |
| `notTested` | a list of texts or `null` | What no test of its covers, a writer's alone |
| `riskiestLine` | text or `null` | The line it trusts least, a writer's alone |
| `evidenceHolds` | a list or `null` | For each requirement of a slice: whether its evidence would fail without the change |
| `evidenceHolds[].id` | text of the form REQ-7 | The requirement |
| `evidenceHolds[].holds` | true or false | Whether it would |
| `evidenceHolds[].reason` | text | Why |
| `verdicts` | a list or `null` | What it says of each finding it was given to check |
| `verdicts[].entry` | text of the form L-7 or shop-L-7 | The finding's entry in the ledger, or its name among what an ended work left |
| `verdicts[].verdict` | one of `confirmed`, `corrected`, `refuted`, `not-judged` | What it says of it |
| `verdicts[].class` | one of `important`, `minor`, `optional`, or `null` | The class the finding should have, where the verdict corrects it or the finding has none |
| `verdicts[].proof` | text | What shows it |
| `reread` | a list or `null` | What it says of each finding after its fix |
| `reread[].entry` | text of the form L-7 | The finding's entry in the ledger |
| `reread[].state` | one of `closed`, `open` | Whether the fix mended it |
| `reread[].evidence` | text | What shows it |
| `checks` | a list or `null` | Each check of its work, a writer's alone |
| `checks[].check` | text | The check |
| `checks[].exitCode` | a whole number | The exit code of its last run |
| `unread` | a list or `null` | What it was to read and did not |
| `unread[].what` | text | What it is |
| `unread[].left` | text | What of it is left |
| `unstructured` | text or `null` | Its last text, where it ended without a report |

### `<work>/<session>/scratch/agent-<id>/set-up.json`

This one lies under the cache root.

| Field | Takes | What it holds |
| --- | --- | --- |
| `files` | a list | The files the project's set-up command left in the agent's copy that Git does not ignore |
| `files[].path` | text | The path in the copy |
| `files[].isNew` | true or false | Whether the command made the file. `false` for a file of the project's that it changed |
| `files[].size` | a number | Its size in bytes, 0 for a link and for a file the command deleted |
| `files[].mtimeMs` | a number | When it was last changed, in milliseconds since 1970, 0 for a link and for a file the command deleted |
