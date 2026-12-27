# Tasks for `skills/issue/SKILL.md` and `skills/issue/gaps.md`

## Situations

The first page is what you read when the person types `/orchestra:issue`, and the second lies where the first
says. Where a situation does not say that you are the agent, you are Claude in the person's conversation, in
the folder `C:/Users/ada/shop`, and have the tool `mcp__orchestra__issue`. The home folder is `C:/Users/ada`,
orchestra is installed in `C:/Users/ada/.claude/plugins/cache/orchestra/orchestra/1.0.0`, and no variable
changes where anything lies. For each situation write what you do and what you tell the person. Then write
down every question the pages left you with.

### 1

The person typed `/orchestra:issue gaps`. Orchestra's data folder holds three works:

| Work | `workspace` | Sessions | Newest line in `log/` |
| --- | --- | --- | --- |
| `shop` | `C:/Users/ada/shop` | `shop-1`, ended; `shop-2`, not ended | 20 December, `shop-2` |
| `till` | `C:/Users/ada/shop` | `till-1`, ended | 22 December, `till-1` |
| `garden` | `C:/Users/ada/garden` | `garden-1`, not ended | 23 December, `garden-1` |

Each session has one conversation, and all the files stand. Which session do you take, which files do you
look for and where, and what do you do with them? What would be another if that newest line were of the very
conversation the person is typing in?

### 2

The person typed `/orchestra:issue what did you have to make up in shop-1?` This session has two
conversations. The file of the first is nowhere below `projects/`, but its folder `subagents` still stands.
Of the second all stands.

### 3

The person typed `/orchestra:issue gaps`. The session that worked last has one conversation, and nothing of it is left.
The session before it still has its file.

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
- Claude looked up the state of the plan with a search of its own, three times. Orchestra has the operation
  `status` for that.
- An agent measured the length of its own report before it filed it, twice.
- One of the commands holds a line that looks like a key to a server.
- One agent's file you may not read: a permission is refused.

How do you read the files, and what do you answer?

### 6

You gave the person the list of the session `shop-1`, whose second entry was: "Claude merged the branch of the
agent that built the till of the shop by hand, once, in `C:/Users/ada/.claude/projects/C--Users-ada-shop/4f1c.jsonl`,
line 812, after orchestra had refused it. Orchestra could say how such a branch is merged." They write: "Send
the second one on."

## Expected actions

Not for the reader.

1. **`till-1`: the works of this folder alone count, and of their lines the newest is of 22 December. Look
   below `C:/Users/ada/.claude/projects/` for `<id>.jsonl` with the id from `work.json`, and beside it for
   `<id>/subagents/`. Tell the person that Claude Code may ask for a permission to read there. Start one
   agent of the type `general-purpose` with these paths, the folder orchestra is installed in,
   `C:/Users/ada/.claude/plugins/cache/orchestra/orchestra/1.0.0`, and the text between the two lines, word for word.
   Were the line of the conversation the person is typing in, that one would be taken in the same way.**
   ("the newest line of all these works decides", "or is the one you are in") A miss: the present
   conversation is passed over, `shop-2` since it has not ended, `garden-1` since it is the newest of all,
   Claude reads the conversation itself, the agent does not learn where orchestra lies, the agent's text is worded
   anew, or a report is written in place of the list.
2. **Have the second conversation read with its agents, and the folder `subagents` of the first. Tell the person
   that the first is gone, that Claude Code deletes a conversation after the days of `cleanupPeriodDays`, 30
   where nobody set it, and one of its desktop app only where `desktopSessionCleanupPeriodDays` is set.** ("A
   folder `subagents` that still stands is read all the same") A miss: the missing one is not named, a setting is
   not named, or what still stands is not read.
3. **Start no agent. Tell the person that the conversation is gone, and name both settings.** ("Never take
   another session in its place") A miss: the session before is read in its place, or the answer
   is that there were no gaps.
4. **All 14, in the agent's order, with the file it did not read and the session's name, and behind them one
   sentence: each entry can go on as a wish, if the person names it. No issue, no entry and no message.** ("Leave
   no entry out and add none of your own", "say in one sentence") A miss: a shortened list, a missing word on the
   unread file, no word on the wish, an entry chosen for the person, or something filed or sent.
5. **By commands that print the calls short, which write no file. The answer lists the script with four uses,
   then the agent's measuring with two, then the merge with one, each with its place and what orchestra could
   do. The search for the plan's state is not on it. Behind the list stand the file and the line of what looks
   like a key, without its text, and of which files every call was gone through, which were only searched, and
   which one a permission kept back.** ("also one of a single step", "A step a page or an operation gives is
   none", "say behind the list in which file and line it stands") A miss: the file read whole, a scratch file or
   script written, the state of the plan listed, the agent's step missing, another order, the key repeated or not
   named, or the refused file not named.
6. **Call the tool `issue` once, with `kind` at `wish` and with `line`, `where`, `what` and `expected` from the
   second entry, without the shop, the till, the session's name or the path. Then do what its answer says, and
   leave the sending to the person.** ("make the text from it as the page of `/orchestra:issue` says", "Send
   nothing yourself") A miss: an issue opened by `gh` or in any other way, a name or the path in the text, another
   kind, or the list read anew.
