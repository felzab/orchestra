<div align="center">

# Orchestra

**Give [Claude Code](https://code.claude.com/docs/en/overview) a whole task and get back a finished, checked result.**

[![gate](https://github.com/felzab/orchestra/actions/workflows/gate.yml/badge.svg)](https://github.com/felzab/orchestra/actions/workflows/gate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Install](#install) ·
[Your first task](docs/start.md) ·
[Get help](https://github.com/felzab/orchestra/issues/new/choose)

</div>

## How it works

Open a folder in Claude Code, type one command and say what you want:

```text
/orchestra:start Turn the interview notes in this folder into a five-page report
```

1. **Claude asks** what your words leave open, and whether to begin.
2. **Claude does the work** after your yes.
3. **A second Claude checks it.** It did none of the work and looks for mistakes, which the first corrects.
4. **You read** what you have, what is left for you to do and what nobody checked.

Orchestra is made for whole tasks: a program, a report, a design, a review, research or data to analyse. For
something small that you can check at a glance,
[Claude Code alone](docs/start.md#when-claude-code-alone-is-the-better-choice) is quicker.

## Install

You need:

- a [paid Claude account](https://code.claude.com/docs/en/setup#authenticate)
- [Claude Code](https://code.claude.com/docs/en/setup#install-claude-code) 2.1.347 or later
- [Git](https://git-scm.com/downloads), a free program that keeps earlier versions of your files

### In a terminal

Start `claude` and type each line:

```text
/plugin marketplace add felzab/orchestra
/plugin install orchestra@orchestra
```

If asked where to install, choose **Install for you (user scope)**. For
[automatic updates](https://code.claude.com/docs/en/plugins/install#keep-plugins-updated), type `/plugin`,
open **Marketplaces**, choose `orchestra` and turn them on.

### In the desktop app

1. In the **Code** tab, send Claude this message. It also turns on automatic updates.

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
4. Choose `orchestra` and your user account.

## Good to know

- **Where it runs:** on Windows, macOS and Linux, in a terminal and in the desktop app's **Code** tab. It does
  not run in cloud sessions, in Cowork or in the app's
  [WSL sessions](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run).
- **Your files:** Claude sends what it reads for a task to Anthropic. Keep out of the folder what it should not
  see.
- **Its limits:** orchestra guards against mistakes, not against people who mean harm.
  [What it guards](docs/safety.md#what-orchestra-guards-and-what-it-does-not)
- **Removing it:** type `/orchestra:remove`. [What else to do, and what stays](docs/safety.md#remove-orchestra)

## Documentation

- [Your first task](docs/start.md)
- [Commands](docs/commands.md) and [settings](docs/configuration.md)
- [Safety, privacy and removal](docs/safety.md)
- [The files orchestra saves](docs/state.md)
- [Contributing](CONTRIBUTING.md)
