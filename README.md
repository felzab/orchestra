<div align="center">

# Orchestra

An add-on for [Claude Code](https://code.claude.com/docs/en/overview) that takes a task from your own
words to a finished result, checked by a second Claude.

[![gate](https://github.com/felzab/orchestra/actions/workflows/gate.yml/badge.svg)](https://github.com/felzab/orchestra/actions/workflows/gate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Your first task](docs/start.md) ·
[Get help](https://github.com/felzab/orchestra/issues/new/choose)

</div>

## What it does for you

Claude Code is Claude at work in your folder. Give orchestra a whole task: a report, plan, design,
program or review, research, data to analyse or files to sort.
[Install orchestra](#install), then open the folder in Claude Code and type:

```text
/orchestra:start Turn the interview notes in this folder into a five-page report
```

Claude asks what your words leave open and, after your yes, does the work. A second Claude that did none
of it looks for mistakes, which the first corrects, unless only a few words or one visual detail change.
The last message says what you have, what remains to do and what nobody checked.

For one small thing you can check at a glance,
[Claude Code alone](docs/start.md#when-claude-code-alone-is-the-better-choice) is quicker.

You need a [paid Claude account](https://code.claude.com/docs/en/setup#authenticate),
[Claude Code](https://code.claude.com/docs/en/setup#install-claude-code) and
[Git](https://git-scm.com/downloads), a free program that keeps earlier versions of your files. Install it
first: Claude Code fetches orchestra with it.

## Install

Orchestra needs Claude Code 2.1.347 or later, and is tested with the latest. In a terminal
`claude update` updates it; the app brings its own.

### In a terminal

Start `claude` and type each line:

```text
/plugin marketplace add felzab/orchestra
/plugin install orchestra@orchestra
/orchestra:setup
```

If asked where to install, choose **Install for you (user scope)**. For
[automatic updates](https://code.claude.com/docs/en/plugins/install#keep-plugins-updated), type
`/plugin`, open **Marketplaces**, choose `orchestra` and turn them on.

### In the desktop app

1. In the **Code** tab, tell Claude this, which also turns on automatic updates:

   ```text
   In my own settings, ~/.claude/settings.json, add this
   under "extraKnownMarketplaces" and change nothing else:
   "orchestra": { "source": { "source": "github", "repo": "felzab/orchestra" },
     "autoUpdate": true }
   ```

2. Quit the app and
   [open it again](https://code.claude.com/docs/en/plugins/troubleshooting#a-plugin-doesnt-update-in-the-desktop-app).
3. Click **+** beside the prompt box, then
   [**Add plugins**](https://code.claude.com/docs/en/plugins/install#install-a-plugin), or **Plugins** and
   **Browse plugins**.
4. Choose `orchestra` and your user account, then type `/orchestra:setup`.

## Where it runs

Orchestra runs on Windows, macOS and Linux, in a terminal and the desktop app's **Code** tab. It does not
run in a cloud session, Cowork, a Projects thread or the app's
[WSL sessions](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run), or over SSH to a
computer without orchestra.

## Your files

Claude sends what it reads for a task to Anthropic, personal data included. Keep out of the folder what
it should not see.

## Remove orchestra

Type `/orchestra:remove`, which shows what goes and asks. Then, in a terminal, run
`claude plugin marketplace remove orchestra`; in the app, click **Customize** or **Plugins** in the
[sidebar](https://code.claude.com/docs/en/desktop#install-plugins), uninstall it and tell Claude to delete
`orchestra` under `extraKnownMarketplaces`. What stays: your files, your tasks' Git branches, published
pages, anything on GitHub and an unused copy.

## What orchestra guards, and what it does not

Orchestra guards against mistakes, not people who mean harm, and only in conversations where you typed
`/orchestra:start`. Only the newest release is mended.

Orchestra's refusals and your deny rules are reminders, no boundary: a command written differently can
pass. Claude Code's [sandbox](https://code.claude.com/docs/en/sandboxing) goes further; Windows itself
has none.
[`permissions.blockWritesOutsideWorkingDirectories`](https://code.claude.com/docs/en/settings-reference#permissions-blockwritesoutsideworkingdirectories)
limits only Claude's file tools and keeps orchestra from saving drafts.

Before Claude publishes with Git, orchestra looks for secret keys. It misses pushes made in a script, put
together while running or sent by `gh api`, and passwords, keys with no known beginning, private names and
pictures. What was public stays public: change that password or key.

## Documentation

[Your first task](docs/start.md), [commands](docs/commands.md), [settings](docs/configuration.md) and
[the files orchestra saves](docs/state.md). [Change orchestra](CONTRIBUTING.md).
