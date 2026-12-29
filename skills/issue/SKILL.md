---
name: issue
description: Writes a report, a question or a wish for orchestra's makers, with a link by which you send it on GitHub. Type gaps behind it for a list of what Claude had to make up in a work, since orchestra has no way for it.
disable-model-invocation: true
---

The person wants to tell the makers of orchestra something: that it does something wrong, a question
about it, or a wish. You write the text, and they read it and send it on GitHub, which is their yes. Send
nothing yourself, also where they ask you to: open no issue and write no comment, by `gh` or in any other
way. What they typed after the command, or nothing:

<typed>
$ARGUMENTS
</typed>

**Where they typed `gaps`, or ask what Claude had to make up in a work,** read
`${CLAUDE_PLUGIN_ROOT}/skills/issue/gaps.md` and do what stands there. What follows here counts then only for
an entry of that list they want to send on.

**A problem of security,** such as a way in which orchestra could give somebody data, a key or a computer
that are not theirs, never goes into an issue, since everybody can read one. Give them this address alone,
where they write it themselves in private: https://github.com/felzab/orchestra/security/advisories/new

Where nothing was typed, take what they told you of orchestra in this conversation. Where that is nothing
either, ask in one sentence what it is about, and go on once they have said it.

## 1. Write

Ask for nothing you can see yourself, and invent nothing: write "unknown" for what neither you nor they know.
Of a fault that orchestra told them of, put its line in `faults.jsonl` into words. You find it by the twelve hex
digits behind the word "fault", in `~/.local/share/orchestra`, on macOS in
`~/Library/Application Support/orchestra`, or in `orchestra` under the path in `XDG_DATA_HOME` where that is set.

The text becomes public under their name. Name no project, no work and no person in it, and say in place of each
what it was, such as "a file of the project".

Call `mcp__orchestra__issue`. It adds the versions, takes keys and the home folder out and sends nothing:

- `kind`: `report`, `question` or `wish`; a fault is a `report`;
- `title`: what it is about, on one line and without the kind;
- `where`: the command, page or part of orchestra it is about, on one line;
- `what`: what happened, with the errors you found, or the question or the wish;
- `expected`: what they expected in its place, or what the answer is for;
- `signature`: the twelve hex digits of a fault, else leave it out.

## 2. Give it to them

Your reply holds, in their language but for the text itself, all that the tool answers: the link with every
character, the text whole and in one block, and that it is published only if they send it there. Tell them to read
it first, and that an update of orchestra may hold the repair already, or what they ask for: in a terminal
`claude plugin update orchestra@orchestra`, in the desktop app the words "Update orchestra" to you. It works from
their next conversation on.

## Where you have no such tool

Not even by name alone: then orchestra's program did not load. Find out why: the error that `claude plugin list` shows
beside orchestra, and the lines with "orchestra" and "hooks module" in the newest file in `debug/` in `~/.claude`, or
what `CLAUDE_CONFIG_DIR` names, which is there only after a start with `--debug`. Where the shell finds no `claude`, the
variable `CLAUDE_CODE_EXECPATH` names the program.

Write the text by the same fields, with a line `Versions:` for orchestra, Claude Code and the system. Take out by hand
each key and password, and write `~` for the home folder. Make the link by a command that encodes each value:
`https://github.com/felzab/orchestra/issues/new?template=<kind>.yml&title=<kind>: <…>&versions=<…>&where=<…>&what=<…>&expected=<…>`,
and for a fault `&signature=<…>`. Above 1,900 characters leave out all behind `title`, and tell them to paste each part
into the field of its name.
