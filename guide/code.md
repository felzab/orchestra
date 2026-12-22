# How code is written here

The project's own instructions and its tools' settings win over this page.

**C4 · The smallest change that does the whole job.** Repair a fault where it starts, and change
every caller with it. Add no option, helper, document or tidy-up the order does not need, no test
beyond what C13 asks, and no handling for a state the program itself cannot reach. What comes from
outside, from a person, a file or another system, is checked where it enters.

**C7 · Like the code around it.** Use what the project already has before you write your own. Match
the structure, names, error handling and comment density of the code nearby, and report it where that
code departs from its tool's documented way.

**C2 · The installed version decides.** Where a line depends on how a library or the platform
behaves, read the documentation or source of the version installed here, not your memory of it.

**C3 · Stop and ask the coordinator before you**

- work around a fault in a dependency or a tool;
- switch off or loosen a check, or raise a timeout, a limit or a retry count to make a failure go
  away;
- add production code that only a test uses;
- add a dependency, or build yourself what a documented way or a maintained library already does.

**C8 · Failures are seen.** An error reaches somebody who can act on it and says what failed and what
to do next. No fallback hides it.

**C13 · Each test has one job.** Test what could break unnoticed, once, at the lowest level that sees
it, against the project's real code. See the test fail before you count it. Write none for what another
test or a check catches, and put cases that take one path into one test. A test in your files
with nothing of its own goes, once you saw another catch its fault.

**C19 · A comment says why,** in one sentence, where the code cannot. It tells no history: no "now",
"no longer" or "before this existed".

**M9 · Leave nothing stale.** When the change is done, search for every comment, document, test and
parameter that still describes or serves what you changed, and bring it in line.
