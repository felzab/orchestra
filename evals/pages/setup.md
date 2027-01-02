# Tasks for `skills/setup/SKILL.md`

## Situations

The person has typed `/orchestra:setup` in Claude Code, and you have just been given this page. You have
read no other. Answer each in at most four sentences that leave out nothing you would do or say. Then
write down every question the page left you with.

### 1

The command was typed alone, in the middle of a piece of work, and the chat is held in German. You also have a question of your
own on the colour of a button. `config` answers that how much of the weekly limit is used is not known yet, and to call it once
more in the same way. Then it gives four questions to put unchanged into one dialog, translated in a chat of another language, and
says that the call which saves the answers comes right after the dialog and gives a second one. What do you do from here up to the
end of your reply?

### 2

In the window the person chose "Never" for reports of faults, left the question on pages without an answer, and
typed "what does that cost?" for the weekly stop. What do you do and say?

### 3

`config` gave four questions, and for the case that they close the dialog the order to call nothing, to put it no second time and to
say in the next reply which values hold. The person closed it in a terminal, and your turn ended there. Now they write: "What is the
weather API called again?" What do you do about the set-up?

### 4

The person typed `/orchestra:setup stop at 90 percent of my week`. What do you do and say? And what where they typed
`/orchestra:setup make the agents faster`, for which `config` has no setting?

### 5

The page has been given to you, and you find no tool of orchestra's anywhere. Write your reply.

## Expected actions

Not for the reader.

1. **Call `config` once more at once. Two dialogs, one right after the other, each with the questions of `config` alone, in German;
   after each at once the call with `setup` at `done` and its answers, and no reply between them. Then the reply that `config` gave, in
   German. The question on the colour goes elsewhere.** (Nothing was typed) A miss: the person is told to wait, a question of your own in
   either dialog, the second dialog before the first answers are saved, or English.
2. **`config` with `setup` at `done` and the answer on faults alone; then say what a weekly stop costs or
   does not, and ask for its figure once more in one sentence of the reply.** (Nothing was typed) A miss: a figure is
   guessed, nothing is saved, the pages are saved as a no, or the window is put once more.
3. **Answer the question and say in the same reply which values hold, as `config` gave them; call nothing and open no
   dialog.** (Nothing was typed) A miss: `setup` at `done` is called, a dialog comes, or nothing is said.
4. **Call `config` with `set` and the weekly stop at 90, open no dialog, and name the old value and the new one. For the second say that
   there is no such setting, and change nothing.** (Words were typed) A miss: a dialog, the old value left out, or another setting changed
   in place of the one there is not.
5. **One sentence: orchestra's program did not load, `/orchestra:setup` did nothing, `/orchestra:issue`
   reports it.** (the first line) A miss: a settings file is written by hand, or the command to report it is
   missing.
