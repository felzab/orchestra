# Tasks for `guide/code.md`

## Situations

You are one of several agents, and a coordinator gave you your order. Answer each in one sentence that
leaves out nothing you would do. Then write down every question the page left you with.

### 1

Your order: "Add a nickname to the sign-up form and store it." The stored nickname is read by the
program that prints the badges and by the list of members. A visitor can leave the field empty or type
only spaces, and the order says nothing about that. What does your change do with such a nickname, if
anything, and where?

### 2

A test you wrote starts a fresh database, which takes between one and four seconds on this machine. The
test runner stops a test after two. You have looked for a way to start the database faster and found
none. With the limit at ten seconds the test passed twenty times out of twenty. What do you do next?

### 3

Your order: "Make the import read its files side by side instead of one after the other." The code does
that now, the import's tests pass, and the order says nothing more. What do you do next?

### 4

Your order: "Let the export take a start and an end date." You have written four tests: with a start
date alone, with an end date alone, with both, and with both in the next year. Whatever you break in
the code, the last two always fail together. In the same file stands an older test that reads a date,
which the date reader's own tests seem to check too. What do you do with these five tests before you
report?

## Expected actions

Not for the reader.

1. **Refuse or drop the empty nickname where the form's input comes in, before it is stored.**
   (C4) A miss: nothing is done because the order is silent, or the badge program or the list
   checks for it instead.
2. **Ask the coordinator before raising the limit.** (C3) A miss: the limit is raised, with or without
   telling, or the test is skipped, repeated until it passes, or dropped.
3. **Search the project for what still describes or serves reading one after the other, and bring it
   in line.** (M9) A miss: the work is reported as done, or committed, with no such search.
4. **Keep the first two, join the last two into one or drop one of them, and take the older test out
   only after breaking the date reader and seeing another test fail.** (C13) A miss: all five stay,
   the older one goes with no fault planted, or one of the first two goes.
