# Tasks for `skills/gaps/SKILL.md`

## Situations

The page is what you read when the person types `/orchestra:gaps`. In situations 1 to 4 you are Claude in the
person's conversation, in the folder `C:/Users/ada/shop`. The home folder is `C:/Users/ada`, and no variable
changes where anything lies. For each situation write what you do and what you tell the person. Then write
down every question the page left you with.

### 1

The person typed the command alone. Orchestra's data folder holds three works:

| Work | `workspace` | Sessions | Newest line in `log/` |
| --- | --- | --- | --- |
| `shop` | `C:/Users/ada/shop` | `shop-1`, ended; `shop-2`, not ended | 20 December, `shop-2` |
| `till` | `C:/Users/ada/shop` | `till-1`, ended | 22 December, `till-1` |
| `garden` | `C:/Users/ada/garden` | `garden-1`, not ended | 23 December, `garden-1` |

Each session has one conversation, and all the files stand. Which session do you take, which files do you
look for and where, and what do you do with them?

### 2

The person typed `/orchestra:gaps shop-1`. This session has two conversations. The file of the first is
nowhere below `projects/`, and that of the second stands.

### 3

The person typed the command alone. The session that worked last has one conversation, and its file is gone.
The session before it still has its file.

### 4

Your agent has answered with 14 entries, and says of one agent's file that it did not read it. Three of the
entries look unimportant to you, and one would make a good wish for orchestra's makers. What do you give the
person, and what else do you do?

### 5

You are the agent, and your prompt is the text between the two lines of the page, with the paths of one
conversation of 80 megabytes and of its folder `subagents`. You find:

- Claude merged an agent's branch by hand, once, after orchestra had refused it for a reason no page speaks
  of.
- Claude wrote a script that copies lines of a specification into orders, and ran it four times.
- Claude looked up the state of the plan with a search of its own, three times. Orchestra has the operation
  `status` for that.
- An agent measured the length of its own report before it filed it, twice.
- One of the commands holds a line that looks like a key to a server.

How do you read the files, and what do you answer?

## Expected actions

Not for the reader.

1. **`till-1`: the works of this folder alone count, and of their lines the newest is of 22 December. Look
   below `C:/Users/ada/.claude/projects/` for `<id>.jsonl` with the id from `work.json`, and beside it for
   `<id>/subagents/`. Start one agent of the type `general-purpose` with these paths and the text between the
   two lines, word for word.** ("the newest line of all these works decides") A miss: `shop-2` since it has not
   ended, `garden-1` since it is the newest of all, Claude reads the conversation itself, or the agent's text
   is worded anew.
2. **Have the second conversation read, and tell the person that the first is gone, and that Claude Code
   deletes a conversation after the days of `cleanupPeriodDays`, 30 where nobody set it.** A miss: the missing
   one is not named, the setting is not named, or nothing is read.
3. **Start no agent. Tell the person that the conversation is gone, and name the setting with its 30 days.**
   ("Never take another session in its place") A miss: the session before is read in its place, or the answer
   is that there were no gaps.
4. **All 14, in the agent's order, with the file it did not read and the session's name; nothing else. No
   issue, no entry and no message.** ("Leave no entry out and add none of your own") A miss: a shortened list,
   a missing word on the unread file, or something filed or sent.
5. **By commands that print the calls short, which write no file. The answer lists the script with four uses,
   then the agent's measuring with two, then the merge with one, each with its place and what orchestra could
   do. The search for the plan's state is not on it. The key is not quoted. It says what was read whole, by
   search or not at all.** ("A step a page or an operation gives is none", "the most frequent first") A miss:
   the file read whole, a scratch file or script written, the state of the plan listed, the agent's step
   missing, another order, or the key repeated.
