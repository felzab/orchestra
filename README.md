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
report, research, a design, data, a plan, a program, files to put in order or a review. Open the folder
in Claude Code and type:

```text
/orchestra:start Turn the interview notes in this folder into a five-page report
```

Claude asks what your words leave open, and whether to begin. After your yes it does the work. A
second Claude that did none of it then looks for mistakes, which the first corrects; only a change of
wording or looks goes without. A very large task gets a plan first and is shared among several. The last
message says what you have, what is left for you to do and what nobody checked.

You need a [paid Claude account](https://code.claude.com/docs/en/setup#authenticate) and Git, a free
program that keeps earlier versions of your files. Orchestra uses it for you, and says how to install it.

## Install

**In a terminal,** start `claude` and type these lines one by one:

```text
/plugin marketplace add felzab/orchestra
/plugin install orchestra@orchestra
/orchestra:setup
```

If pasted lines ask where to install, choose the first answer, **Install for you (user scope)**.

**In the desktop app,** open the **Code** tab and say this to Claude:

```text
In my own settings, ~/.claude/settings.json, add this under "extraKnownMarketplaces" and change nothing else:
"orchestra": { "source": { "source": "github", "repo": "felzab/orchestra" }, "autoUpdate": true }
```

[Quit the app and open it again](https://code.claude.com/docs/en/plugins/troubleshooting#a-plugin-doesnt-update-in-the-desktop-app).
Click **+** beside the prompt box, then
[**Add plugins**](https://code.claude.com/docs/en/plugins/install#install-a-plugin), or **Plugins** and
then **Browse plugins**. Choose `orchestra` and your user account, and type `/orchestra:setup`.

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
Projects thread. In the app it also does not run in
[a WSL session](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run), nor in one over
SSH where only your own computer has it.

## On your computer

Claude reads the files a work needs, personal data in them included, so leave out of the folder what it
should not see.

To remove orchestra, first type `/orchestra:remove`, which shows what goes and asks first. Then run
`claude plugin marketplace remove orchestra`
[in a terminal](https://code.claude.com/docs/en/plugins/cli-reference#plugin-marketplace-remove), or
uninstall it in the app under **+**, **Plugins**,
[**Manage plugins**](https://code.claude.com/docs/en/desktop#install-plugins). Your files, the Git
branches of your tasks, published pages, what is on GitHub and an unused copy of orchestra stay.

## What orchestra guards, and what it does not

Orchestra keeps Claude from many mistakes, but it is no protection against somebody who means harm.

## Documentation

- [Your first task](docs/start.md): how a task goes.
- [Commands](docs/commands.md): what you can type.
- [Settings](docs/configuration.md): what you can change.
- [Files](docs/state.md): what orchestra saves, and how to repair it.

To report a problem or change orchestra, see [CONTRIBUTING.md](CONTRIBUTING.md). Licence:
[MIT](LICENSE).
