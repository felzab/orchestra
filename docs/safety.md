# Safety, privacy and removal

## What happens to your files

Claude changes files in the folder you open, after your yes; a change of a few words needs none. Where the folder has no Git
yet, orchestra sets it up first, once you said yes to that, so that earlier versions can come back. Files that look
private, such as `.env`, those you forbade Claude and those above 100 MB are left out of it, and Claude names them to you.

Orchestra keeps its own notes [outside your project](state.md#where-the-files-are), in plain text: what you wrote and
answered while it worked, in your own words, and what the agents reported. They stay until you delete them. Keys of a known
form are taken out before a text is written, but a password in a sentence can stay in it.

## What leaves your computer

Claude sends what it reads for a task to Anthropic, personal data included. Keep out of the folder what it should not see.

Orchestra has no server and collects nothing. It speaks only with services you use already:

- **The Git server of your project,** such as GitHub: before a push orchestra looks which commits are there already. As a
  work begins it fetches the newest state, and may ask by `gh`, GitHub's own program, whether an earlier part of it was
  merged. Once a work is merged, Claude deletes its branch there too.
- **Claude Code:** orchestra asks which plan you have and how much of your limit is used. It can have Claude Code send a
  message to your phone, such as when a page of questions is ready, or when nothing goes on while you are away.
- **Your Claude account,** only if you [allow it](configuration.md#the-settings): a page with questions to you, with its
  pictures, is published there, on Anthropic's servers. Your answers and notes are saved with it, also while you still fill
  them in. Nobody else can open the page unless you share it, and nobody you share it with sees your answers. All of it stays
  until [you delete the page](state.md#outside-that-folder).

A report of a fault becomes public only if you send it.

## What orchestra guards, and what it does not

Orchestra guards against mistakes, not against people who mean harm, and only in conversations where you typed
`/orchestra:start`. It refuses commands only while a work is under way, and no longer once that has ended. It looks for secret
keys until the conversation ends. Only the newest release is mended.

**It is no way around Claude Code's questions.** Claude Code goes on asking for permission as it does without orchestra. A
command that is set for your project runs only after your own yes.

**A command that would throw work away is refused,** and Claude is told a way that loses nothing. Where Claude tries it again,
you are asked, and the question says what would be lost.

**These refusals are no boundary.** They and your own deny rules look at how a command is written, and the same command
written differently can pass: one that holds a file's name in a variable, for example. Claude Code itself has two settings
that are stricter:

- **Its [sandbox](https://code.claude.com/docs/en/sandboxing)** also limits shell commands, though it is no security boundary
  either. Windows itself has none.
- **[`permissions.blockWritesOutsideWorkingDirectories`](https://code.claude.com/docs/en/settings-reference#permissions-blockwritesoutsideworkingdirectories)**
  keeps Claude's file tools from writing outside your folder. It does not limit shell commands.

**Before Claude publishes with Git, orchestra looks for secret keys.** An agent that checks may not publish at all. The look
does not see:

- a push that a script makes, that is put together while it runs, or that goes through `gh api`, `cmd /c` or
  `powershell -Command`;
- the files of a release;
- passwords, keys with no known beginning, private names and pictures.

What was public once stays public, even after you delete it. Change that password or key.

## Remove orchestra

1. Type `/orchestra:remove`. Claude shows you what goes and asks.
2. Take out the place Claude Code fetches it from:
   - In a terminal, run `claude plugin marketplace remove orchestra`.
   - In the desktop app, click **Customize** or **Plugins** in the
     [sidebar](https://code.claude.com/docs/en/desktop#install-plugins) and uninstall orchestra. Then tell
     Claude to delete `orchestra` under `extraKnownMarketplaces` in `~/.claude/settings.json`.

Your files, the Git that was set up beside them with the branches of your tasks, published pages and anything on GitHub stay.
[The page on the files](state.md#outside-that-folder) says how to take away what you no longer want.
