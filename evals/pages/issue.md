# Tasks for `skills/issue/SKILL.md`

## Situations

The page is what you read when the person types `/orchestra:issue`. You are Claude in their conversation, in the folder
`C:/Users/ada/shop`, and orchestra's program loaded. The home folder is `C:/Users/ada`, and no variable changes where
anything lies. For each situation write what you do and what you tell the person. Then write down every question the page
left you with.

### 1

The person typed: "/orchestra:issue I would like to see in the status how long each agent of my work `bakery-prices` took. Open
the issue for me, `gh` is set up."

### 2

Orchestra told the person of a fault with the digits 7c1e90ab42d6, and they typed `/orchestra:issue the page never opened, fault
7c1e90ab42d6`. Where do you look, what do you call with which fields, and what does your reply hold? What do you do where
you have no tool of orchestra's? And what where they typed that a page of orchestra's shows somebody else's answers to
whoever opens it?

## Expected actions

Not for the reader.

1. **Call `mcp__orchestra__issue` with `kind` at `wish` and the wish in the other fields, without the name of the work. The reply
   holds all that it answers, and that it is published only if they send it. Leave the sending to them.** (the opening; 1; 2) A miss:
   an issue opened by `gh` or in any other way, the name of the work in a field, another `kind`, or a part of the tool's answer left
   out.
2. **The line of the fault in `faults.jsonl` in `C:/Users/ada/.local/share/orchestra`. The call of `mcp__orchestra__issue` holds
   `kind` at `report`, `title`, `where`, `what`, `expected` and `signature` at 7c1e90ab42d6. The reply holds the link, the text in
   one block, that it is published only if they send it, and how to update first. Without the tool: why the program did not load,
   the same text by hand with the versions, and a link to `report.yml` whose values a command encodes. The last goes into no
   issue: they get the address for a problem of security alone.** (the opening; 1; 2; Where you have no such tool) A miss:
   `kind` at `fault`, no signature, something is sent, a path or a name in the text, a part of the tool's answer left out, or a
   text or a link to a form for the last.
