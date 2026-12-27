<div align="center">

# Orchestra

An add-on for [Claude Code](https://code.claude.com/docs/en/overview) that takes a task from your own
words to a finished result, which a second Claude has checked.

[![gate](https://github.com/felzab/orchestra/actions/workflows/gate.yml/badge.svg)](https://github.com/felzab/orchestra/actions/workflows/gate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Your first task](docs/start.md) · [Commands](docs/commands.md) ·
[Get help](https://github.com/felzab/orchestra/issues/new/choose)

</div>

## What it does for you

Claude Code is Claude at work on the files in a folder of yours. Give orchestra a whole task: a
report, a plan, a design, a program, a review, research, data to analyse or files to sort.
[Install orchestra](#install), then open the folder in Claude Code and type:

```text
/orchestra:start Turn the interview notes in this folder into a five-page report
```

Claude asks what your words leave open, and whether to begin. After your yes it does the work. A
second Claude that did none of it then looks for mistakes, which the first corrects; only a change of
wording or appearance skips this. A very large task is built in parts and checked at the end, and a
still larger one also in between. The last message says what you have, what is left for you to do and
what nobody checked.

For one small thing you can check at a glance,
[Claude Code alone](docs/start.md#when-claude-code-alone-is-the-better-choice) is quicker.

You need a [paid Claude account](https://code.claude.com/docs/en/setup#authenticate),
[Claude Code](https://code.claude.com/docs/en/setup#install-claude-code) and Git, a free program that
keeps earlier versions of your files. Orchestra uses Git for you, and says how to install it.

## Install

Either way installs orchestra for every folder. Orchestra needs Claude Code 2.1.347 or later, and is
built for and tested with the latest. In a terminal `claude update` updates it; the app brings its own.

### In a terminal

Start `claude` and type these lines in turn:

```text
/plugin marketplace add felzab/orchestra
/plugin install orchestra@orchestra
/orchestra:setup
```

If you are asked where to install, choose the first answer, **Install for you (user scope)**. For
[automatic updates](https://code.claude.com/docs/en/plugins/install#keep-plugins-updated), type
`/plugin`, open **Marketplaces**, choose `orchestra` and turn them on.

### In the desktop app

1. Open the **Code** tab and say this to Claude, which also turns on automatic updates:

   ```text
   In my own settings, ~/.claude/settings.json, add this
   under "extraKnownMarketplaces" and change nothing else:
   "orchestra": { "source": { "source": "github", "repo": "felzab/orchestra" },
     "autoUpdate": true }
   ```

2. Quit the app and
   [open it again](https://code.claude.com/docs/en/plugins/troubleshooting#a-plugin-doesnt-update-in-the-desktop-app).
3. Click **+** beside the prompt box, then
   [**Add plugins**](https://code.claude.com/docs/en/plugins/install#install-a-plugin), or **Plugins**
   and then **Browse plugins**.
4. Choose `orchestra` and your user account.
5. Type `/orchestra:setup`.

## Where it runs

Orchestra runs on Windows, macOS and Linux, in a terminal and the **Code** tab of the desktop app. It
does not run in:

- a cloud session of Claude Code
- Cowork or a Projects thread, synced there from claude.ai
- [a WSL session](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run) in the app
- an SSH session in the app, unless the other computer has orchestra

## Your files

Claude reads the files a task needs and sends what it reads to Anthropic, personal data included. Keep
out of the folder what Claude should not see.

## Remove orchestra

First type `/orchestra:remove`, which shows what goes and asks you. Then, in a terminal, run
`claude plugin marketplace remove orchestra`; in the app, click **Customize** or **Plugins** in the
[sidebar](https://code.claude.com/docs/en/desktop#install-plugins) and uninstall it. What stays:
your files, the Git branches of your tasks, published pages, anything on GitHub and an unused copy of
orchestra.

## What orchestra guards, and what it does not

Orchestra keeps Claude from many mistakes, but it is no protection against somebody who means harm.

## Documentation

- [Your first task](docs/start.md)
- [Commands](docs/commands.md)
- [Settings](docs/configuration.md)
- [Files](docs/state.md): what orchestra saves, and how to repair it.

[Report a problem](https://github.com/felzab/orchestra/issues/new/choose) or
[change orchestra](CONTRIBUTING.md). Licence: [MIT](LICENSE).
