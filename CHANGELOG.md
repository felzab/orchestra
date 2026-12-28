# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - Unreleased

Claude builds in your conversation, and a second Claude that built none of it checks the result.

### Added

- **One command for a whole task:** `/orchestra:start` and your wish. Claude asks what your words leave open and
  whether to begin, does the work, has it checked and tells you what you have.
- **A check by somebody else:** one agent, or two where a mistake could do real harm. A large work gets one more.
- **A look at how it is made:** in a large work, and wherever you ask for the best code, an agent first reads only how
  the work is made, and Claude corrects that before the check.
- **Large works in parts and stages,** each stage checked and finished by itself.
- **A page for questions** that need a look, such as two designs side by side, also for your phone.
- **A stop for your week:** nothing new begins once a share of your weekly limit is used, which you set.
- **Commands** to see how far the work is, to stop, to leave Claude alone, to change your settings, to report a
  fault and to remove orchestra: [all of them](docs/commands.md).
- **Git set up for you:** orchestra offers to install it where it is missing.

### Known limits

"Untried" means that nobody has worked in this way with orchestra yet. If you do, please tell us with
`/orchestra:issue` how it went.

**Where you work**

- Untried: a whole task on a Mac or in the extension for VS Code; plan mode; Claude Code's sandbox;
  PowerShell in place of Git Bash; installing and updating with the desktop app's buttons; letting orchestra
  install Git.
- With `permissions.blockWritesOutsideWorkingDirectories` on and no Git in the folder, the agent that checks cannot
  save drafts until you add [orchestra's cache folder](docs/state.md#where-the-files-are) with `/add-dir` in each
  conversation.
- Accept-edits mode may ask you more often than you expect.
- In the desktop app several conversations may be called "Orchestra start", and after the stop button an
  agent may go on. `/orchestra:stop` ends them all.
- Orchestra does not run in a cloud session, Cowork, a Projects thread or the app's WSL sessions, or over
  SSH to a computer without orchestra.

**Your account and payment**

- Orchestra does not see which account runs. Before you change it, type `/orchestra:stop finish`, which lets
  the running agents finish and gives you the two steps.
- Untried: that change by `/login` in a terminal; a Team or Enterprise account; an organisation's settings.
- On Pro and Max the share of your week you are told may be far off.
- With an API key, Amazon Bedrock, Google Cloud or Microsoft Foundry the weekly stop may be missing.
- With extra usage switched on, agents may wait at 100 percent without asking you.

**Leaving it alone overnight**

- Untried: a real weekly reset; a computer asleep for hours; orchestra's own messages to your phone.

**Large works, folders and tools**

- Untried: more than about 28,000 changed lines; large stages; a folder that OneDrive, iCloud or Dropbox
  syncs; merging a pull request on GitHub as a task starts; a design tool such as Figma.
- With tens of thousands of files and no Git, the first start may take minutes.

**Questions on other devices**

- Untried: the page of questions on Android, in Safari or Firefox, or with a screen reader.
- On a page made from a terminal, the button may only copy your answers: paste them yourself.
- If your account cannot publish pages, your phone may get only the file's place on your computer.
- The explanation before a question may be missing in the app and on the phone.
