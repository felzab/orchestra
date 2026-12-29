---
name: remove
description: Deletes everything orchestra keeps on this computer, or only the work whose name you type behind it. Claude shows you what goes and asks first.
disable-model-invocation: true
---

The person wants to delete what orchestra keeps on this computer: the one work they name here, or everything where they
name none.

<typed>
$ARGUMENTS
</typed>

Nothing brings back what is deleted. Delete only what you have shown them, and nothing outside orchestra's two folders.
Leave what you do not know, and say so.

1. **Look, and change nothing.** Read `${CLAUDE_PLUGIN_ROOT}/docs/state.md` from "Where the files are" to "Mending a file".
   It says where the two folders lie and what is in them.
   - Of one work go its folder in both, and each file in `held/`, `started/` and `waiting/` that names it at `work`. Open
     these files, since the names of two works can begin alike. Of everything go all the files and folders the page names.
   - An agent may still be at work where a file in the work's `agents/` has `running` or `dispatched` at `state`. If the
     last line in `log/` is less than an hour old, delete nothing: the person first types `/orchestra:stop` in the
     conversation of that work. If it is older, say in the question that you cannot tell.
   - Agents leave copies of the project and branches in it, which stay. `workspace` in `work.json` is the project's folder;
     `agents/` names them at `tree` and `branch`, and `sessions` in `work.json` names further branches. Look with Git which
     still stand, and which hold commits that the main branch lacks, or changes in no commit. Where the project's folder is
     gone, say that you could not look.
2. **Ask once,** with the ask tool. The dialog hides what you write before it, so the question itself names:
   - what goes, each work by its name, and the two folders it lies in;
   - that their answers and the reports lie nowhere else, so they first copy what they want to keep;
   - what stays: their files, their Git commits, published pages and what is on GitHub, and by its name each copy and
     branch with work that is nowhere else.

   The answers are "Delete it" and "Delete nothing". For everything they are "Delete everything", "Delete the works, keep
   my settings", which keeps `my-settings.json`, `policies/` and `written/`, and "Delete nothing". Where you have no ask tool,
   ask in your reply and wait. After any other answer delete nothing, and go by their words.
3. **Delete after the yes.** Write out each path whole, with no `*` and no variable. Keep to this order, so that a second
   try finds what a first one left:
   1. the work's files in `held/`, `started/` and `waiting/`, after which orchestra writes nothing more into the work;
   2. its folder in the cache root;
   3. all in its folder in the data root but `work.json`, then `work.json`, then the empty folder;
   4. for everything, the rest you have shown, and at last each of the two folders if it is empty.

   Where something cannot be deleted, as a file another program holds open, stop and name it. The same command takes the
   rest later.
4. **Look again, and say what is gone and what stays.** Name each copy and branch, and offer to delete it. On Windows
   delete each link in a copy before the copy, since `git worktree remove` empties the folder a link leads to. After "Delete
   everything" say that orchestra itself is still installed, and give them step 2 of "Remove orchestra" in
   `${CLAUDE_PLUGIN_ROOT}/docs/safety.md`.
