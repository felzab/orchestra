# This project's goals

**P1 · What orchestra is.** A public Claude Code plugin with one maintainer, for anyone
who uses Claude Code: for code and for other work, in a folder with or without git. Windows, macOS
and Linux count equally, and nothing is needed beyond Claude Code itself and, for work that changes
files, Git, which orchestra offers to install. The quality of what a person gets comes first, then
how fast and how cheaply they get it.

**P4 · It interrupts only where needed.** The person, and Claude in its work, are
interrupted only by what they must act on. A handler that speaks on every prompt, and a notice shown
again after its first showing, are not built.

**P5 · One grammar, held by a test.** Every page of one kind has one shape, and a test
holds the shape where no schema already holds it: the tables of `docs/state.md`.

**P6 · What a load costs is counted.** One figure is compared between versions: the time the plugin
adds per tool call, taken by `checks/baseline/speed.py` before and after, in one sitting each.

**P7 · Nothing only for agents.** A stranger sees an ordinary project. The product exists for agents,
so this holds for the repository's own upkeep: a check that exists only because agents develop this
plugin, and not because its users need it, lives in `.claude/`, or in `checks/` where it reads the
repository's files.

**P8 · The settings outside the tree.** The hosting service's branch protection,
environments and alerts, and the marketplace's update setting, are named in the contributing guide's
one section for them.
