<div align="center">

# Orchestra

**A plugin for [Claude Code](https://code.claude.com/docs/en/overview) that takes a whole task to a finished result, checked by a second Claude.**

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
3. **A second Claude checks it.** It did none of the work and looks for mistakes, and the first corrects them.
4. **You read** what you have, what is left for you to do and what nobody checked.

Orchestra is made for whole tasks: a program, a report, a design, a review, research or data to analyse. For
something small that you can check at a glance,
[Claude Code alone](docs/start.md#when-claude-code-alone-is-the-better-choice) is quicker.

## Install

You need:

- a [paid Claude account](https://code.claude.com/docs/en/setup#authenticate)
- [Claude Code](https://code.claude.com/docs/en/setup#install-claude-code) 2.1.347 or later, or the up-to-date
  [desktop app](https://code.claude.com/docs/en/desktop-quickstart), which includes it
- [Git](https://git-scm.com/downloads), a free program that keeps earlier versions of your files

### In a terminal

```text
claude plugin install orchestra --marketplace felzab/orchestra
```

For [automatic updates](https://code.claude.com/docs/en/plugins/install#keep-plugins-updated), start `claude`,
type `/plugin`, open **Marketplaces**, choose `orchestra` and turn them on.

### In the desktop app

1. In the **Code** tab, send Claude this message. It also turns on automatic updates:
   each new version then arrives by itself and runs with your rights. To
   [update by hand](#update-by-hand), set `"autoUpdate"` to `false`.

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
5. Open a new conversation in the folder of [your first task](docs/start.md).

### Update by hand

Without automatic updates, run `claude plugin update orchestra@orchestra` in a terminal, or send Claude "Update
orchestra" in the desktop app. The new version runs from your next conversation on.

## Good to know

- **Where it runs:** on Windows, macOS and Linux, in a terminal and in the desktop app's **Code** tab. It does
  not run in cloud sessions, in Cowork or in the app's
  [WSL sessions](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run).
- **Your files:** Claude changes files in the folder you open. If the folder has no Git yet, your yes to the work
  also sets that up, so that earlier versions can come back. What Claude reads goes to Anthropic: keep out what it
  should not see.
- **What it uses:** the second Claude counts towards your Claude limit too. In our own few trials a task used about
  three times what Claude Code alone uses, and about one and a half times what it uses with one check at the end. Once
  a share of your weekly limit is used, which you can set, orchestra begins no new work.
- **Its limits:** orchestra guards against mistakes, not against people who mean harm.
  [What it guards](docs/safety.md#what-orchestra-guards-and-what-it-does-not)
- **Removing it:** type `/orchestra:remove`. [What else to do, and what stays](docs/safety.md#remove-orchestra)

## Documentation

- [Your first task](docs/start.md)
- [Commands](docs/commands.md) and [settings](docs/configuration.md)
- [Safety, privacy and removal](docs/safety.md)
- [The files orchestra saves](docs/state.md)
- [Contributing](CONTRIBUTING.md)
