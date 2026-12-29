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

## 1. Collect

- **The versions:** what `claude --version` prints, orchestra's own from `claude plugin list`, and the system.
  Where the shell finds no `claude`, the variable `CLAUDE_CODE_EXECPATH` names the program.
- **Of a fault that orchestra told them of,** its line in `faults.jsonl`, by the twelve hex digits behind the
  word "fault" where they have them. The file lies in `~/.local/share/orchestra`, on macOS in
  `~/Library/Application Support/orchestra`, or in `orchestra` under the path in `XDG_DATA_HOME` where that is
  set.
- **Where orchestra's program did not load,** which is so where you have no tool `mcp__orchestra__config`, not
  even by name alone: the error that `claude plugin list` shows beside orchestra, and the lines with
  "orchestra" and "hooks module" in the newest file in `debug/` in Claude Code's configuration folder,
  `~/.claude` or what `CLAUDE_CONFIG_DIR` names. Claude Code writes that file only where it was started with
  `--debug`. In a terminal the person finds the errors in `/plugin` under **Errors**.

Ask for nothing you can see yourself, and invent nothing: write "unknown" for what neither you nor they know.

## 2. Write

It becomes public under their name, so write into it:

- no key and no password, also none that stands in an error or a line of a log;
- no path in their home folder: write `~` for it;
- no name of a project, a work or a person.

Say in place of each what it was, such as "a file of the project". Keep to this form:

```text
Title: <report, question or wish>: <what it is about, on one line>
Versions: orchestra <version>, Claude Code <version>, <the system and its version>
Where: <the command, page or part of orchestra it is about>
What happened or what is asked: <what happened, with the errors and lines you found, or the question or the wish>
Expected: <what they expected in its place, or what the answer is for>
Signature: <the twelve hex digits of a fault, else leave this line out>
```

## 3. Give it to them

Your reply holds, in their language but for the text itself:

1. The link that opens the form on GitHub, already filled in, with every character. Have a command encode each value:
   `https://github.com/felzab/orchestra/issues/new?template=<report, question or wish>.yml&title=<…>&versions=<…>&where=<…>&what=<…>&expected=<…>`,
   and for a fault `&signature=<…>`. Where it gets longer than 1,900 characters, leave out all behind `title`, and
   tell them to paste each part into the field of its name.
2. The text, whole and in one block.
3. That it is published only if they send it there, and that they read it first. An update of orchestra may hold the
   repair already, or what they ask for: in a terminal `claude plugin update orchestra@orchestra`, in the desktop app
   the words "Update orchestra" to you. It works from their next conversation on.
