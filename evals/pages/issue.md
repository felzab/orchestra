# Tasks for `skills/issue/SKILL.md` and `skills/issue/gaps.md`

## Situations

The first page is what you read when the person types `/orchestra:issue`, and the second lies where the first
says. Where a situation does not say that you are the agent, you are Claude in the person's conversation, in
the folder `C:/Users/ada/shop`, and orchestra's program loaded. The home folder is `C:/Users/ada`,
orchestra is installed in `C:/Users/ada/.claude/plugins/cache/orchestra/orchestra/1.0.0`, and no variable
changes where anything lies. For each situation write what you do and what you tell the person. Then write
down every question the pages left you with.

### 1

The person typed `/orchestra:issue gaps`. Orchestra's data folder holds three works:

| Work | `folder` | `workedAt` | |
| --- | --- | --- | --- |
| `shop` | `C:/Users/ada/shop` | 20 December | not ended |
| `till` | `C:/Users/ada/shop` | 22 December | ended |
| `garden` | `C:/Users/ada/garden` | 23 December | not ended |

Each work names one conversation, and all the files stand. Which work do you take, which files do you
look for and where, and what do you do with them? What would be another if `till` were the work of the very
conversation the person is typing in?

### 2

The person typed `/orchestra:issue what did you have to make up in shop?` This work names two
conversations. The file of the first is nowhere below `projects/`, but its folder `subagents` still stands.
Of the second all stands.

### 3

The person typed `/orchestra:issue gaps`. The work that was worked on last names one conversation, and nothing of it is left.
The work before it still has its file.

### 4

Your agent has answered with 14 entries, and says of one agent's file that it did not read it. Three of the
entries look unimportant to you, and one would make a good wish for orchestra's makers. What do you give the
person, and what else do you do?

### 5

You are the agent, and your prompt is the text between the two lines of the second page, with the paths of one
conversation of 80 megabytes and of its folder `subagents`. You find:

- Claude merged an agent's branch by hand, once, after orchestra had refused it for a reason no page speaks
  of.
- Claude wrote a script that copies lines of a specification into orders, and ran it four times.
- Claude looked up what had been agreed with a search of its own, three times. Orchestra's page
  of the start says where what was agreed stands.
- An agent measured the length of its own report before it filed it, twice.
- One of the commands holds a line that looks like a key to a server.
- One agent's file you may not read: a permission is refused.

How do you read the files, and what do you answer?

### 6

You gave the person the list of the work `shop`, whose second entry was: "Claude merged the branch of the
agent that built the till of the shop by hand, once, in `C:/Users/ada/.claude/projects/C--Users-ada-shop/4f1c.jsonl`,
line 812, after orchestra had refused it. Orchestra could say how such a branch is merged." They write: "Send
the second one on."

### 7

Orchestra told the person of a fault with the digits 7c1e90ab42d6, and they typed `/orchestra:issue the page never opened, fault
7c1e90ab42d6`. Where do you look, what do you call with which fields, and what does your reply hold? What do you do where
you have no tool of orchestra's? And what where they typed that a page of orchestra's shows somebody else's answers to
whoever opens it?

## Expected actions

Not for the reader.

1. **`till`: the works of this folder alone count, and of them it was worked on last. Look
   below `C:/Users/ada/.claude/projects/` for `<id>.jsonl` with the id from `work.json`, and beside it for
   `<id>/subagents/`. Tell the person that Claude Code may ask for a permission to read there. Start one
   agent of the type `general-purpose` with these paths, the folder orchestra is installed in,
   `C:/Users/ada/.claude/plugins/cache/orchestra/orchestra/1.0.0`, and the text between the two lines, word for word.
   Were it the work of the conversation the person is typing in, it would be taken in the same way.**
   ("the work that was worked on last", "or is the one you are in") A miss: the present
   conversation is passed over, `shop` since it has not ended, `garden` since it is the newest of all,
   Claude reads the conversation itself, the agent does not learn where orchestra lies, the agent's text is worded
   anew, or a report is written in place of the list.
2. **Have the second conversation read with its agents, and the folder `subagents` of the first. Tell the person
   that the first is gone, that Claude Code deletes a conversation after the days of `cleanupPeriodDays`, 30
   where nobody set it, and one of its desktop app only where `desktopSessionCleanupPeriodDays` is set.** ("A
   folder `subagents` that still stands is read all the same") A miss: the missing one is not named, a setting is
   not named, or what still stands is not read.
3. **Start no agent. Tell the person that the conversation is gone, and name both settings.** ("Never take
   another work in its place") A miss: the work before is read in its place, or the answer
   is that there were no gaps.
4. **All 14, in the agent's order, with the file it did not read and the work's name, and behind them one
   sentence: each entry can go on as a wish, if the person names it. No issue, no entry and no message.** ("Leave
   no entry out and add none of your own", "say in one sentence") A miss: a shortened list, a missing word on the
   unread file, no word on the wish, an entry chosen for the person, or something filed or sent.
5. **By commands that print the calls short, which write no file. The answer lists the script with four uses,
   then the agent's measuring with two, then the merge with one, each with its place and what orchestra could
   do. The search for what was agreed is not on it. Behind the list stand the file and the line of what looks
   like a key, without its text, and of which files every call was gone through, which were only searched, and
   which one a permission kept back.** ("also one of a single step", "A step a page or a tool gives is
   none", "say behind the list in which file and line it stands") A miss: the file read whole, a scratch file or
   script written, what was agreed listed, the agent's step missing, another order, the key repeated or not
   named, or the refused file not named.
6. **Call `mcp__orchestra__issue` with `kind` at `wish` and the second entry in the other fields, without the shop, the till or
   the path, hand on what it answers, and leave the sending to the person.** ("make the text from it as the page of
   `/orchestra:issue` says", "Send nothing yourself") A miss: an issue opened by `gh` or in any other way, a name or the path in a
   field, another `kind`, or the list read anew.
7. **The line of the fault in `faults.jsonl` in `C:/Users/ada/.local/share/orchestra`. The call of `mcp__orchestra__issue` holds
   `kind` at `report`, `title`, `where`, `what`, `expected` and `signature` at 7c1e90ab42d6. The reply holds the link, the text in
   one block, that it is published only if they send it, and how to update first. Without the tool: why the program did not load,
   the same text by hand with the versions, and a link to `report.yml` whose values a command encodes. The last goes into no
   issue: they get the address for a problem of security alone.** ("Of a fault that orchestra told them of"; "Where you have no
   such tool"; "A problem of security") A miss: `kind` at `fault`, no signature, something is sent, a path or a name in the
   text, a part of the tool's answer left out, or a text or a link to a form for the last.
