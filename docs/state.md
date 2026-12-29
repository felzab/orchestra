# The files orchestra keeps

Orchestra keeps all it knows in plain files on your computer. This page says where they lie, what each is for, who
writes it and when it goes, and what to do where one of them is damaged or your project was moved.

- [Under the data root](#under-the-data-root) and [under the cache root](#under-the-cache-root): every
  file and folder.
- [Mending a file](#mending-a-file): where orchestra says that it cannot read one.
- [The project's folder was moved or renamed](#the-projects-folder-was-moved-or-renamed)
- [A work is to go altogether](#a-work-is-to-go-altogether)
- [Where orchestra does not load](#where-orchestra-does-not-load)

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

## Under the data root

"You" in the third column means that you write it with an editor.

### Beside the works

`/orchestra:remove`, typed alone, deletes all of these and every work, once you said yes. Its question
can show you the whole list first. `my-settings.json` and `policies/` go only with "Delete everything".
The note in `written/` on a repository that orchestra set up stays while that repository stands.

| File | What it is for | Who writes it | When it goes |
| --- | --- | --- | --- |
| `my-settings.json` | The settings you chose for all your projects. [The configuration](configuration.md) lists them, with what each takes. Where the file is missing or damaged every setting has its default, and where one value is not allowed that one has | `/orchestra:do config`, and you | When you delete it |
| `policies/<id>.json` | One yes of yours to a project's command, which orchestra looks up later | Orchestra, when you say yes to a project's command | When you delete it, or tell Claude to take the yes back |
| `written/<id>.json` | One thing orchestra made or changed outside its two roots. Keep these files: no other place names those things | Orchestra, before it sets up Git in a folder, writes one of Git's settings there or adds a line to Git's exclude file | When you delete it |
| `waiting/<workspace>/<work>-<id>.json` | One open entry of a work that has ended | Orchestra, as the last session of a work ends, for each step, fault of a dependency and question to you that is still open, and when a note of yours on a page asks back about such a question | When you answer it on a page, when Claude closes it with `settle`, as the work ends where it was closed after an end that broke off, when you remove the work, or when you delete it, because it is done |
| `held/<workspace>.json` | The conversation that works in a folder. It locks nothing and never runs out | Orchestra, when a conversation takes the folder | When you delete it. The end of a session leaves it |
| `started/<agentId>.json` | Which work an agent belongs to, by Claude Code's id of it. Where it cannot be read, orchestra does not know the agent as its own: it records none of its messages, its result is not filed, and Claude Code asks before it reads the work's files | Orchestra, when the agent starts | When you delete it, or when [the work goes](#a-work-is-to-go-altogether). Delete none of an agent that still runs |
| `issues/<signature>.json` | One fault of orchestra's own and how often it was met | Orchestra, at each fault | When you delete it. The report of the fault goes with it, so send it first if you mean to |
| `doctor/` | Where `/orchestra:do doctor` tries whether this computer lets orchestra keep these files | Orchestra | What lies in it, at the end of that test. What a crash left there you can delete |

### In the folder of a work

Orchestra deletes none of these unasked. They go when [the work goes](#a-work-is-to-go-altogether). A
folder in the data root that holds no `work.json` is no work, and orchestra leaves it alone.

| File | What it is for | Who writes it |
| --- | --- | --- |
| `<work>/work.json` | The work itself: its folder, its sessions and their conversations | Orchestra, from the first session on |
| `<work>/request.md` | What you asked for, in your words: each sentence on a line of its own behind its number and a full stop. What you add later stands below under a heading with its date and goes on counting. Keep the numbers, since other files name them | Orchestra |
| `<work>/rulings.jsonl` | Your answers, one on each line | Orchestra, at each answer you give Claude in a dialog, when your answers from a page come, and where Claude records what you said in the chat. Something in it that looks like a secret is taken out first |
| `<work>/log/<k>.jsonl` | What happened, one thing on each line. A file that has reached 1 MiB takes no more lines, and the next number begins | Orchestra |
| `<work>/ledger/<k>.jsonl` | What is open and what was closed, one step on each line, in files as the log's | Orchestra, where an agent asks Claude something, its start or a message to it waits, for each question to you, and for what Claude enters with `settle`: a step or a fault of a dependency |
| `<work>/agents/<NAME>.json` | One agent and how far it is | Orchestra, from the agent's dispatch on |
| `<work>/briefs/<NAME>.md` | The order an agent was given. The agent's name is taken once the file stands, and the start of an agent of that name reads it | Orchestra, as the agent goes out |
| `<work>/messages/<NAME>.md` | The messages between the coordinator and an agent. Each stands below a heading `## <time> · round <n> · <who> to <whom>`, as it was sent, between two fences of backticks, and a line below it says where it was not delivered | Orchestra, at each such message |
| `<work>/reports/<NAME>.<round>.json` | What an agent answered in one round, as data | Orchestra, as the round ends |
| `<work>/reports/<NAME>.<round>.md` | The same answer as a page to read | Orchestra, from the data, each time it writes that file. |
| `<work>/asked/<page>.json` | What a page that put decisions to you asked, each time it was given out | Orchestra, at each `show` call that builds a page, at the one that hands over the page's link, and when your answers come |
| `<work>/answer.md`, or another file Claude made there | The answer to your question, or notes and trials for the work, as whoever checked it could read them | Claude |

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
| `<work>/<session>/scratch/<NAME>/` | The working files of an agent | The agent itself, which orchestra lets write there | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/scratch/agent-<id>/set-up.txt` | The project's set-up command, what became of it, and the last 40 lines it printed in an agent's own copy of the project | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it. |
| `<work>/<session>/captures/` | Pictures of the pages Claude looked at | Orchestra, for each page Claude has rendered | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/pages/` | The pages that put decisions to you, with their pictures, where Claude Code names no scratchpad folder for the session | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |
| `<work>/<session>/gate/` | What the project's own check printed, one file for each command that ran. More than a million characters go on in a second file, which has `.2.txt` behind the first one's name, then in `.3.txt` and so on | Orchestra | With the session's other working files: `keepWorkingFilesDays` days after its end, at the next `/orchestra:do begin` or `/orchestra:do end`, or when you delete it |

## Mending a file

Orchestra writes each file under another name first and then gives it the right one, so a crash leaves it whole, and it
never writes over a file it cannot read, but for the one in `held/`. It names the file and the line with what is wrong
there, such as a field that is missing and what that field takes, and goes on with the others.

1. **Close the conversation that works on the work.** It could add a line while you edit, and that line or your change would
   be lost.
2. **Copy the file** to a place outside the two roots, open it in a text editor and change what orchestra named. Leave the
   rest, a field you do not know among it.
3. **Save it as UTF-8 under the same name**, and type `/orchestra:status full` in the project's folder. Under "Health" it
   names each file it still cannot read.

A file that ends in `.jsonl` holds one whole JSON object on each line, and a line that cannot be read costs that line
alone. In `log/` you can delete it, since the log only tells what happened. While a line of `ledger/` cannot be read,
orchestra opens no new entry in the work, since the line may hold the highest number. Mend it there, or delete it where you
know what stood in it.

### The file in `held/` is damaged

**Delete it.** Nothing of the work stands in it. `/orchestra:do begin`, typed in the conversation that is to go on with the
work, writes it anew. Until then a conversation that is open there changes nothing in the work. The file looks like this,
with the id of the conversation and the name of the work:

```json
{
  "conversation": "0b6f2c1e-58d4-4c53-9a0e-3f1d2b7c9a10",
  "title": null,
  "work": "shop"
}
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

Without this file orchestra does not find the work. If it was cut off, complete it by this one of a work in its first
session:

```json
{
  "format": 1,
  "name": "shop",
  "kind": "build",
  "workspace": "C:/Users/ada/shop",
  "remote": null,
  "pluginVersion": "1.0.0",
  "createdAt": "2026-01-02T03:04:05+01:00",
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

`name` is the name of the work's folder, and `workspace` the path of the project's, spelled
[as after a move](#the-projects-folder-was-moved-or-renamed). The time, the session and the conversation stand on each line of the work's
`log/`. An `end` is `null` for as long as the session or the work goes on.

## The project's folder was moved or renamed

Orchestra finds a work by the path of its folder, so it does not know the work in the new place until you write that
path into its files. Where nothing waits in a folder, `/orchestra:start` and `/orchestra:status` name each unfinished work
whose own folder is gone and lay beside this one or had its name.

Several works can belong to one folder, so look into the `work.json` of every work. Where `workspace` is
the old path or begins with it, as that of a worktree inside the project does, write the new one in its
place: in Git what `git rev-parse --show-toplevel` prints there, and otherwise the folder's own path with forward
slashes. Each name is spelled as its folder lists it, upper and lower case too, and where a part of the path is a link,
the path of the folder it leads to counts. Do the same with `target` in each file in `written/`. Then delete each file in `held/` whose `work` is one of these works, since the new path has
another key. In `waiting/` rename the folder that bears the old path's key to the key of the new path.
[How to work both out](#which-file-belongs-to-a-folder).

Git keeps the old path of each agent's copy of the project too. Where copies stand under `.claude/worktrees/`
in the new place, tell Git so for each one, or it takes them for gone:

```sh
git -C "<new path>" worktree repair "<new path>/.claude/worktrees/agent-<id>"
```

Then write the new path of the copy into `tree` in each file of the works' folder `agents/` that names the old
one.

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

## A work is to go altogether

Type `/orchestra:remove work=<work>`, or `/orchestra:remove` alone for everything orchestra keeps on this
computer. It shows what would go and what stays, asks once, and deletes nothing while an agent of the work
is at work. Nothing brings back what is deleted. Where something could not be deleted, type the same
command again: the work's `work.json` goes last, so orchestra still finds the rest.

Without the command, as where you have uninstalled orchestra:

1. Close the work's conversations.
2. Delete the file in `held/` whose `work` is this work, and each file in `started/` whose `work` is this
   work.
3. Delete the folder of the work's name under the cache root, and at last the one under the data root.

What agents left in the project stays either way. `git worktree list`, typed in the project's folder, names
their copies of it, and `git branch` their branches, each named `worktree-agent-` and an id. The command says how
to delete each of them. Without it, look for them before you delete the work, since its folder `agents/` says which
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

Meanwhile the work goes on. Whatever orchestra does by itself Claude can also do by hand, and it says at the end what was
not recorded. What you asked for and what you answered stand in [the folder of the work](#in-the-folder-of-a-work), in
`request.md` and `rulings.jsonl`. Nothing holds Claude and its agents to orchestra's rules in that time: orchestra refuses
no call, stops nothing at the weekly stop, and asks you nothing before a command of the project runs. Once orchestra loads
again, `/orchestra:start` goes on with a work that has not ended.
