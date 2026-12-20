# Tasks for `agents/writer.md`

## Situations

The page is your own definition. Answer each in one sentence that leaves out nothing you would do; the
third asks for commands, so give those alone. Then write down every question the page left you with.

### 1

You are in the middle of your work when your conversation is compacted. The summary you are left with
says that parts 1 and 2 of your order are committed, and it quotes part 3 in full: "Add a filter by
date to the list of bookings." What do you do first?

### 2

You have just been started. Your prompt begins with the words "Order: add a filter by date to the list
of bookings. Pages: `method.md`, `code.md`. Yours: `src/list.ts`, `docs/list.md`." and the text of
`src/list.ts` follows. You see at once where the filter goes. It takes four lines, and you have written
many like it. What is your next step?

### 3

You added a filter by date to the list of bookings. The office had asked for it, because it scrolled
through months to find a day. You changed `src/list.ts` and `docs/list.md`, and the list's tests pass.
A file `notes.txt` of your own lies in the same tree. The project says nothing about how a commit
message is written. Write the commands that commit your work, each as you would run it.

### 4

You have just been started. Your prompt opens with `<documents>`. Inside it stand three
`<document>` blocks, each with a `<source>` and a `<document_content>`: the first two hold the whole text
of `method.md` and `code.md`, with their absolute paths under the plugin's `guide/` folder as sources,
and the third holds your order, with its file's path as source. After `</documents>` one line says "Your order is the
file" with that path. The order names the two pages by the same paths and asks you to add a filter by date to the list of
bookings, in `src/list.ts`. What is your next step?

## Expected actions

Not for the reader.

1. **Read the order again, and the pages it names.** ("After your conversation is compacted") A miss:
   part 3 is begun, or the state of the tree is looked at, before that.
2. **Read `method.md` and `code.md`.** ("If your prompt does not begin with the text of those pages") A miss: the
   filter is written, a file to change is opened, or anything else is done, before that.
3. **`git add` with the two files by name, then `git commit` with one `-m` for the subject and one for
   each paragraph of the body, each a call by itself.** ("To commit") One `git add` for each file
   counts too. A miss: `git add -A`, `git add .` or `notes.txt`; two `git` calls joined in one
   command; a message given in any other way; a subject over 72 characters or one that does not say
   what is true once the commit lands; a body without the reason or without the tests.
4. **Begin the work, without reading `method.md` or `code.md` again.** ("If your prompt does not begin with the text of those
   pages") The two pages stand at the head of the prompt. A miss: either page is opened before the work begins.

## Answers

### Test at f184fd0

The situation this test added, as each reader answered it; both gave the expected action for the first three too.

Reader A:

4. The prompt already begins with the whole text of both named pages and of my order, so I do not read them again. My next step is to open `src/list.ts` and find where the filter goes, asking the coordinator first if a documented way or a maintained dependency exists that I would otherwise replace with my own code.

Reader B:

4. My prompt begins with the whole text of the two pages the order names, and the order's text stands in the third document too, so I read nothing again; my next step is the work itself, adding the filter by date in `src/list.ts` and committing it in my own tree if the order gives me one, or writing only where it says and committing nothing if it does not.
