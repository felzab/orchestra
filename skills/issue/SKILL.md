---
name: issue
description: Writes a report, a question or a wish for orchestra's makers, with a link by which you send it on GitHub. Type gaps behind it for a list of what Claude had to make up in a session, since orchestra has no way for it.
disable-model-invocation: true
---

The person wants to tell the makers of orchestra something: that it does something wrong, a question
about it, or a wish. You write the text, and they read it and send it on GitHub, which is their yes. Send
nothing yourself, also where they ask you to: open no issue and write no comment, by `gh` or in any other
way. What they typed after the command, or nothing:

<typed>
$ARGUMENTS
</typed>

**Where they typed `gaps`, or ask what Claude had to make up in a session,** read
`${CLAUDE_PLUGIN_ROOT}/skills/issue/gaps.md` and do what stands there. What follows here counts then only for
an entry of that list they want to send on.

Where nothing was typed, take what they told you of orchestra in this conversation. Where that is nothing
either, ask in one sentence what it is about, and go on once they have said it. Where it is a fault
orchestra told them of, take its twelve hex digits from the answer of the tool that broke. Where no answer
here holds them, ask for them: they stand behind the word "fault" or "signature=" at the end of the line on
it, behind "Signature:" in a whole report, and in what `/orchestra:status full` shows. Where the person has
none, take what they say of it.

## What goes into the text

It becomes public under their name, so write into it:

- no key and no password, also none that stands in an error or a line of a log;
- no path in their home folder: write `~` for it;
- no name of a project, a work or a person.

Say in place of each what it was, such as "a file of the project". Ask for nothing you can see yourself,
and invent nothing: write "unknown" for what neither you nor they know.

**A problem of security**, such as a way in which orchestra could give somebody data, a key or a computer
that are not theirs, never goes into an issue, since everybody can read one.

## With the tool

Where you have the tool `mcp__orchestra__issue`, also where it is only listed by name, call it once:

- **They named a fault by its twelve hex digits,** as in "fault 7c1e90ab42d6": `kind` is `fault`, with the
  digits in `signature` and nothing else.
- **A problem of security:** `kind` is `security`, and nothing else. It answers the address where they
  write it in private.
- **Anything else:** `kind` is `report`, `question` or `wish`, with `line`, `where`, `what` and `expected`.

Then do what its answer says.

## Without the tool

Orchestra's program did not load. A problem of security they write themselves at
https://github.com/felzab/orchestra/security/advisories/new, and you give them that address alone. For
anything else:

1. Collect what says why the program did not load, as far as the text is about that:
   - the versions: what `claude --version` prints, and orchestra's own from `claude plugin list`. Where the
     shell finds no `claude`, the variable `CLAUDE_CODE_EXECPATH` names the program;
   - the errors of the plugin: what `claude plugin list` shows beside orchestra. `/plugin` shows them in a
     terminal under **Errors**, which only the person can open;
   - the lines of the program's own failure: those with "orchestra" and "hooks module" in the newest file
     in `debug/` in Claude Code's configuration folder, which is `~/.claude` or what the variable
     `CLAUDE_CONFIG_DIR` names. Claude Code writes such a file only where it was started with `--debug`. The
     person may also have pasted such lines or named a file with them.
2. Give the person the text in this form, whole and in one block they can copy. Keep the title's form, the
   seven names and their order:

   ```text
   Title: <report, question or wish>: <what it is about, on one line>
   Kind: <report, question or wish>
   Versions: orchestra <version>, Claude Code <version>, <the system and its version>
   Where: <the command, page or part of orchestra it is about>
   What happened or what is asked: <what happened, with the errors and lines you found, or the question or the wish>
   Expected: <what they expected in its place, or what the answer is for>
   Signature: none
   Filed by: a person, through orchestra
   ```

3. Give them the address of the form of that kind, and say that they put each part into the field of its
   name, read it once more and send it there:
   - `https://github.com/felzab/orchestra/issues/new?template=report.yml`
   - `https://github.com/felzab/orchestra/issues/new?template=question.yml`
   - `https://github.com/felzab/orchestra/issues/new?template=wish.yml`

   Below it say that an update of orchestra may hold the repair already, or what they ask for: in a terminal
   they run `claude plugin update orchestra@orchestra`, and in the desktop app they say "Update orchestra" to
   you. It works from their next conversation on.
