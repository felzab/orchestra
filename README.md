<div align="center">

# Orchestra

An add-on for [Claude Code](https://code.claude.com/docs/en/overview) that takes a task from your own
words to a finished result, which a second Claude has checked.

[![gate](https://github.com/felzab/orchestra/actions/workflows/gate.yml/badge.svg)](https://github.com/felzab/orchestra/actions/workflows/gate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Your first task](docs/start.md) · [Commands](docs/commands.md) ·
[Questions](https://github.com/felzab/orchestra/issues/new/choose)

</div>

## What it does for you

Claude Code is Claude at work on the files in a folder of yours. Give orchestra a whole task there: a
report, research, a design, a table of data, a plan, a program, files to put in order, or a review of
something you have. Open the folder in Claude Code and type:

```text
/orchestra:start Turn the interview notes in this folder into a five-page report
```

Claude asks what your words leave open, and whether to begin. After your yes it does the work. Then a
second Claude, which did none of it, looks for mistakes, and the first corrects them; only a mere
change of wording or looks goes without. A very large task gets a plan first and is shared among
several. The last message says what you have, what is left for you to do and what nobody checked.

You need a [paid Claude account](https://code.claude.com/docs/en/setup#authenticate) and Git, a free
program that keeps earlier versions of your files. You need not know it: orchestra uses it for you, and
says how to install it.

## Install

**In a terminal,** start `claude` and type these lines one by one:

```text
/plugin marketplace add felzab/orchestra
/plugin install orchestra@orchestra
/orchestra:setup
```

**In the desktop app,** open the **Code** tab and say this to Claude:

```text
In my own settings, ~/.claude/settings.json, add this under "extraKnownMarketplaces" and change nothing else:
"orchestra": { "source": { "source": "github", "repo": "felzab/orchestra" }, "autoUpdate": true }
```

Then start a new session, click **+** beside the prompt box, then **Plugins** and **Browse plugins**
([**Add plugins**](https://code.claude.com/docs/en/plugins/install#install-a-plugin) in some versions).
Choose `orchestra` and your user account, and type `/orchestra:setup`.

Orchestra then works
[in every folder](https://code.claude.com/docs/en/plugins/install#choose-an-install-scope).

The text for the app also turns on
[automatic updates](https://code.claude.com/docs/en/settings-reference#extraknownmarketplaces). In a
terminal, type `/plugin`, open **Marketplaces**, choose `orchestra` and
[turn them on](https://code.claude.com/docs/en/plugins/install#keep-plugins-updated).

Orchestra is built for and tested with the latest Claude Code, and can be installed from 2.1.347 on. In a
terminal `claude update` [updates it](https://code.claude.com/docs/en/setup#update-claude-code); the app
[brings its own](https://code.claude.com/docs/en/desktop#claude-code-version-in-the-code-tab).

## Where it runs

Orchestra runs on Windows, macOS and Linux, in a terminal and in the **Code** tab of the desktop app. It
does not run in a cloud session of Claude Code, nor as a plugin synced from claude.ai into Cowork or a
Projects thread. In the app it does not run in
[a WSL session](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run) either, nor in one
over SSH where it is installed on your own computer alone.

## On your computer

Claude reads the files a work needs, personal data in them included, so leave out of the folder what it
should not see.

To remove orchestra, first type `/orchestra:remove`, which shows what it would delete and asks. Then
uninstall it with `/plugin` in a terminal, or in the app under **+**, **Plugins**,
[**Manage plugins**](https://code.claude.com/docs/en/desktop#install-plugins). Your files, their Git
history, published pages and what is on GitHub stay.

## What orchestra guards, and what it does not

Orchestra keeps Claude from many mistakes, but it is no protection against somebody who means harm.

## Documentation

- [Your first task](docs/start.md): how a task goes, from start to end.
- [Commands](docs/commands.md): what you can type.
- [Settings](docs/configuration.md): what you can change.
- [Files](docs/state.md): what orchestra saves, where, and how to repair it.

[CONTRIBUTING.md](CONTRIBUTING.md) says how to report a problem or change orchestra. The licence is
[MIT](LICENSE).
