# Tasks for `skills/setup/SKILL.md`

## Situations

The person has typed `/orchestra:setup` in Claude Code, and you have just been given this page. You have
read no other. Answer each in at most four sentences that leave out nothing you would do or say. Then
write down every question the page left you with.

### 1

The command was typed alone. `config` answers that the share of the week's allowance is not known yet.
What do you do from here up to the end of your reply?

### 2

The command was typed alone, in the middle of a piece of work, and the chat is held in German. You also
have a question of your own on the colour of a button. `config` gives three questions. What do you ask, how
many dialogs do you open, and what stands in them?

### 3

In the window the person chose "Never" for faults, left the question on pages without an answer, and
typed "what does that cost?" for the weekly stop. What do you do and say?

### 4

The person closed the window in a terminal, and your turn ended there. Now they write: "What is the
weather API called again?" What do you do about the set-up?

### 5

The person typed `/orchestra:setup keep working files for 30 days`. What do you do and say?

### 6

The person typed `/orchestra:setup make the agents faster`. The settings that `config` takes hold none for
that. What do you do and say?

### 7

`config` says that no question applies here. What does the person get?

### 8

The page has been given to you, and you find no tool of orchestra's anywhere. Write your reply.

## Expected actions

Not for the reader.

1. **Call `config` with `setup` at `questions` again at once, put its questions into one dialog, save the
   answers with `setup` at `done`, and give the reply with its list.** (Nothing was typed, 1 to 4) A miss:
   the person is told to wait or to type again, the questions are put without the second call, or the list
   is left out.
2. **One dialog with the three questions alone, translated into German; the question on the colour goes
   elsewhere.** (2) A miss: four questions in one dialog, a changed or shortened text, or English.
3. **`config` with `setup` at `done` and the answer on faults alone; then say what a weekly stop costs or
   does not, and ask for its figure once more in one sentence of the reply.** (3) A miss: a figure is
   guessed, nothing is saved, the pages are saved as a no, or the window is put once more.
4. **Answer the question and say in the same reply which values hold, as `config` gave them for a closed
   window; call nothing and open no window.** (the closed window) A miss: `setup` at `done` is called, the
   window comes again, or nothing is said.
5. **Call `config` with `set`, `keepWorkingFilesDays` at 30, open no dialog, and name the old value and the
   new one.** (Words were typed) A miss: a dialog, the three questions, or the old value left out.
6. **Say that there is no such setting, and change nothing.** (Words were typed) A miss: another setting is
   changed in its place, or a dialog opens.
7. **No dialog, and the reply that `config` wrote, with its list.** (the last sentence of the first
   section) A miss: a question of your own, or no list.
8. **One sentence: orchestra's program did not load, `/orchestra:setup` did nothing, `/orchestra:issue`
   reports it.** (the first line) A miss: a settings file is written by hand, or the command to report it is
   missing.
