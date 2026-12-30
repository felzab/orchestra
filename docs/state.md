# The files orchestra keeps

Orchestra writes down what a task needs in plain files on your computer, so that nothing is lost when a conversation ends. You
never have to open them. This page is for when you want to look, repair something or take it away.

## Where the files are

All of them lie in one folder, named `orchestra`:

| System | Folder |
| --- | --- |
| Windows | `%USERPROFILE%\.local\share\orchestra` |
| Linux, and WSL, the Linux inside Windows | `~/.local/share/orchestra` |
| macOS | `~/Library/Application Support/orchestra` |

Where the variable `XDG_DATA_HOME` names a folder by its whole path, `orchestra` lies in that one instead. WSL has a home
folder of its own, and so a folder of orchestra's of its own. The folder stays when you uninstall orchestra.

| File | What it holds |
| --- | --- |
| `my-settings.json` | The settings you changed. [What each does](configuration.md#the-settings) |
| `approvals.json` | Your yes to the command of a project, an entry for each. Without its entry you are asked again |
| `faults.jsonl` | The faults orchestra had itself, a line each, for a report you may want to send |
| `works/<name>/` | One folder for each work, a task you gave with `/orchestra:start` |

In the folder of a work lie:

| File | What it holds |
| --- | --- |
| `work.json` | How the work stands: its folder, its conversations, who checked it and when |
| `answers.jsonl` | What you wrote and answered, in your own words, a line each |
| `reports/` | What each agent that checked answered |
| `pages/` | The page on which the work asked you something, as files, and in `page.json` its questions and your answers |
| `refused.jsonl` | What asked for your permission while you were away and was refused, a line each |
| `gate.txt` | What the project's own check printed last |

Nothing of this is deleted by itself. A file with `.tmp-` in its name is left over from a write that was cut short: delete it.

## Outside that folder

`/orchestra:remove` leaves these where they are. In your project:

- **The hidden folder `.git`,** where the project had none and orchestra set Git up after your yes. It holds the earlier
  versions of your files, under the name "Orchestra" where Git did not know yours. If you delete it, your files stay as they
  are, and no earlier version can come back.
- **Copies of the project in `.claude/worktrees/`,** one for each agent that checks. They go when the work ends, and Claude
  names one that stays. Have Claude remove it, together with its Git branch: on Windows, deleting such a copy by hand can
  empty a folder that a link in it leads to.
- **Lines in `.git/info/exclude`,** which keep files out of your versions: `.claude/worktrees/` for those copies, and where
  orchestra set Git up, the names of files that hold passwords or keys and each file it left out. Delete the line of a file
  that you want in your versions.
- **`.claude/orchestra/config.json`,** if the project was given [a check of its own](configuration.md#the-projects-own-check).
  Delete the file, and the project has none.

Elsewhere:

- **The copy of a synced folder,** if you agreed to one. It is an ordinary folder of yours.
- **On your Claude account,** each page of questions that you allowed there, with its pictures, your answers and your notes,
  also those you began and did not send. [Your list of pages](https://claude.ai/code/artifacts) shows them. To delete one, type
  `/artifacts` in Claude Code in a terminal, choose it and press `d`.
- **In the system's temporary folder,** while the project's own check runs, a file whose name begins with `orchestra-`. It goes
  when the check ends. One that a crash left there you can delete.

## Repair a file

Orchestra never writes over a file it cannot read. It names the file and what is wrong with it, and goes on with the others.
The simplest way is to tell Claude: "Repair this file, and keep a copy of it first."

By hand: close the conversation that works on the work, copy the file to another place, correct in a text editor what orchestra
named, and save it as UTF-8, the usual form of a text file.

- In a file that ends in `.jsonl` each line stands for itself: a line you delete costs that line alone.
- Without `my-settings.json` every setting has its default again.
- Without `work.json` orchestra does not know the work any more. What you wrote and what the agents reported still lie beside
  it, and Claude can read them for a new start.

## The project's folder was moved or renamed

Orchestra knows a work by the folder it belongs to. Type `/orchestra:start` alone in the new place, and Claude names the work
whose folder is gone. Give the folder its old name and place back, or have a new work go on in the new one with what you asked for
and answered.

To go on with the old work itself in the new place, write the new path behind `"folder"` in its `work.json`, whole and with
forward slashes, as in `"C:/Users/ada/shop"`, with upper and lower case as the folders have them.

## Take a work away

Type `/orchestra:remove <name>` for one work, or `/orchestra:remove` alone for everything. Claude shows you what goes and what
stays, and asks once. Nothing brings it back. The names stand in `works/`.

By hand, also after you uninstalled orchestra: delete the work's folder in `works/`, or the whole folder `orchestra`, while no
conversation works on it.

## Where orchestra does not load

A part of orchestra is a [mod](https://code.claude.com/docs/en/plugins/mods/overview), a program that runs inside Claude Code.
Where it did not load, Claude says so as you type a command of orchestra's. The usual reasons:

- In the desktop app, a session in WSL runs no plugin, and one over SSH, on another computer, runs none that is installed
  only on yours. [Where mods run](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run)
- `"disableAllHooks": true` in your settings stops every mod, and so does `allowManagedModsOnly`, which your organization may
  have set. Started with `--safe-mode`, Claude Code loads nothing of orchestra.

With none of these, type `/orchestra:issue`: it works without the program too, collects the errors and writes a report.

Meanwhile Claude can do the work by hand and says at the end what was not recorded. In that time orchestra refuses no command,
looks for no keys before a push, stops nothing at your weekly stop and writes down nothing you say. Once it loads again,
`/orchestra:start` goes on with a work that has not ended.
