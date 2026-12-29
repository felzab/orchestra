# Safety, privacy and removal

## What happens to your files

Claude changes files in the folder you open, after your yes; a change of a few words needs none. Where the
folder has no Git yet, Claude sets it up first, in a hidden folder beside your files, so that earlier versions
can come back.

Orchestra keeps its own notes [outside your project](state.md#where-the-files-are), in plain text. They hold what you
asked for and what you answered, in your own words, and what the agents reported. They stay until you delete them.
Keys of a known form are taken out before a text is written, but a password in a sentence can stay in it.

## What leaves your computer

Claude sends what it reads for a task to Anthropic, personal data included. Keep out of the folder what it
should not see.

Orchestra has no server and collects nothing. Its own program speaks only with services you use already:

- **The Git server of your project:** it fetches the newest state as a work begins, and looks before a push which
  branches are there. Once the pull request of a finished work is merged, it deletes the branch of that work there.
- **GitHub:** it asks about that pull request and, after a fault of its own, whether a newer version of orchestra is
  out.
- **Claude Code:** it asks which plan you have and how much of your limit is used. It can have Claude Code send a
  notice to your phone, such as when a question waits for you while you are away.
- **Web pages:** it opens a page in your browser, without a window, where Claude needs a picture of it.

A report of a fault becomes public only if you send it, and a page with a question to you goes to your Claude account
only if you [allow that](configuration.md).

## What orchestra guards, and what it does not

Orchestra guards against mistakes, not against people who mean harm, and only in conversations where you
typed `/orchestra:start`. Only the newest release is mended.

**It is no way around Claude Code's questions.** A command that is set for your project runs, a web page elsewhere is
opened for a picture of it, and a picture of yours goes on a page only where Claude Code allows it or you said yes. A
file is drawn cut off from the internet, though on Windows it can still open a folder that another computer shares. A page
that a program on your computer serves can still load something from the internet, or lead there.

**Its refusals are no boundary.** They and your own deny rules look at how a command is written, and the
same command written differently can pass: one that holds a file's name in a variable, for example. Claude
Code itself has two settings that are stricter:

- **Its [sandbox](https://code.claude.com/docs/en/sandboxing)** also covers shell commands, though it is no
  security boundary either. Windows itself has none.
- **[`permissions.blockWritesOutsideWorkingDirectories`](https://code.claude.com/docs/en/settings-reference#permissions-blockwritesoutsideworkingdirectories)**
  limits only Claude's file tools, and keeps orchestra from saving drafts.

**Before Claude publishes with Git, orchestra looks for secret keys.** It does not see:

- a push that a script makes, that is put together while it runs, or that goes through `gh api`;
- passwords, keys with no known beginning, private names and pictures.

What was public once stays public, even after you delete it. Change that password or key.

## Remove orchestra

1. Type `/orchestra:remove`. Claude shows you what goes and asks.
2. Take out the place Claude Code fetches it from:
   - In a terminal, run `claude plugin marketplace remove orchestra`.
   - In the desktop app, click **Customize** or **Plugins** in the
     [sidebar](https://code.claude.com/docs/en/desktop#install-plugins) and uninstall orchestra. Then tell
     Claude to delete `orchestra` under `extraKnownMarketplaces` in `~/.claude/settings.json`.

Your files, the Git that Claude set up beside them, the Git branches of your tasks, published pages and anything on
GitHub stay. So does a copy of orchestra that nothing uses any more.
