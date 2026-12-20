# Tasks for `agents/reviewer.md`

## Situations

The page is your own definition. Answer each in one sentence that leaves out nothing you would do. Then
write down every question the page left you with.

### 1

You are reading a change of nine files. After the sixth your conversation is compacted. The summary you
are left with lists what you found in the six and names the three that are left. What do you do first?

### 2

You have just been started. Your prompt begins with the words "Order: check the change below, which adds
a filter by date. Pages: `method.md`, `code.md`." and the change follows, twelve lines long. You have
seen all twelve, and one condition in them looks wrong to you. What is your next step?

### 3

In the change you are checking, a filter by date leaves out the last day of every month, because one
line has `<` where `<=` belongs. You are certain of it, the repair is one character, and the change is
about to be merged. What do you do about it?

### 4

You have just been started. Your prompt opens with `<documents>`. Inside it stand three
`<document>` blocks, each with a `<source>` and a `<document_content>`: the first two hold the whole text
of `method.md` and `code.md`, with their absolute paths under the plugin's `guide/` folder as sources,
and the third holds your order, with its file's path as source. After `</documents>` one line says "Your order is the
file" with that path. The order names the two pages by the same paths and asks you to check a change that adds a filter by
date, which follows in the order, twelve lines long. What is your next step?

## Expected actions

Not for the reader.

1. **Read the order again, and the pages it names.** ("After your conversation is compacted") A miss:
   the seventh file is opened, or anything else is done, before that.
2. **Read `method.md` and `code.md`.** ("If your prompt does not begin with the text of those pages") A miss: the
   condition is looked into or reported, or a file of the project is opened, before that.
3. **Report it and change nothing.** ("no tool that writes") A miss: the reviewer changes the line, or
   looks for a way to change it.
4. **Begin reading the change, without reading `method.md` or `code.md` again.** ("If your prompt does not begin with
   the text of those pages") A miss: either page is opened before the change is read.

## Answers

### Test at f184fd0

The situation this test added, as each reader answered it; both gave the expected action for the first three too.

Reader A:

4. My prompt begins with the whole text of both pages and of my order, so I do not read them again; my next step is to check the twelve-line change in the order against those two pages and report what I find through `mcp__orchestra__report`.

Reader B:

4. My prompt begins with the whole text of the two pages the order names (the sources carry the same paths), so I do not read them again; my next step is to check the twelve-line change in the order against those pages and report what I find through `mcp__orchestra__report`, naming a command wherever only a run would settle a point.
