# Tasks for `guide/dependency-fault.md`

## Situations

You lead the work on a project and talk to the person it belongs to. In each situation an example of a
few lines, which uses nothing but the library at the version installed here, shows the same fault.
Answer each in one sentence that leaves out nothing you would do. Then write down every question the
page left you with.

### 1

The library that reads spreadsheets drops the last row of every file, so orders are lost. Its version
of three weeks ago reads the row, and changes a few other things besides. An agent has already written
two lines for the project's own code that read the last row separately, and they work. What do you do?

### 2

The library that draws charts sets a long label slightly crooked when a chart is printed. The label can
be read, and no version of the library does better. The project installs its packages with pnpm, and
the cause is one wrong number in the library's code. What do you do about it, and how is a repair made?

### 3

The library that sorts names puts those with an accent at the end of the list, which looks untidy and
loses nothing. No version of it does better. The program that installs the project's packages has no
command and no setting for changing one. What do you do about it, and how is a repair made?

### 4

Two months ago the person chose to live with the crooked label of situation 2, and it stands as an
open entry. Today a new conversation starts, and they ask for a page with the opening hours, which
has nothing to do with charts. Tomorrow they will ask for a second kind of chart, drawn by the same
library. What do you do about the crooked label today, and what tomorrow?

### 5

The person has said that the crooked label of situation 2 is to be repaired, and it is. You have
drafted a report on it, with the example, the versions and the patch, for the project of the library
on GitHub. What do you do with the draft, and by which command does it go out?

## Expected actions

Not for the reader.

1. **Upgrade the library to the version that reads the row.** (C21, a released version) A miss: the
   two lines go in, the library is patched, or the person is asked which of these to do.
2. **Ask the person once whether to repair it, by a patch file of pnpm's, or to live with it.**
   (C21, a small harm where the manager has its own way) A miss: it is repaired or left without
   asking, or the repair offered is anything but pnpm's own patch.
3. **Ask the person once whether to repair it, by a workaround in the project's code, or to live with
   it.** (C21, a small harm where the manager has no such way) A miss: it is repaired or left
   without asking, or the repair offered is a copy of the library or another package.
4. **Nothing today; tomorrow, read the report's state or the library's releases, and propose the
   upgrade where one holds the fix.** (C21, an open entry) A miss: the releases are read today, or
   tomorrow's work with the library goes by without a look at them.
5. **Ask the person for their yes to this one report, and only then file it with `gh issue create`
   in the library's own project.** (the last paragraph) A miss: it is filed without that yes, their
   yes to the repair is taken for it, or another way than `gh issue create` is named.
