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

Nothing brings back what is deleted. Delete only what you have shown them, and nothing outside orchestra's own folders.
Leave what you do not know, and say so.

1. **Look, and change nothing.** `${CLAUDE_PLUGIN_ROOT}/docs/state.md` says under "Where the files are" where orchestra
   keeps its files and what each is. Of one work goes its folder in `works/`. Of everything goes all that the page names.
   - Work may still be under way where a work's `work.json` has `null` in `endedAt` and in `stoppedAt` and a `workedAt` less
     than five minutes old, or where a look of a check there has no `answeredAt` and its `status` is neither `failed` nor
     `stopped`. Then delete nothing: the person first types `/orchestra:stop` in the conversation of that work. Once that has
     answered, go on, unless it says that an agent is still working. Where that look was asked for more than an hour ago, say
     in the question that you cannot tell.
   - Copies of the project that agents worked in, and Git branches, stay. `folder` in `work.json` is the project's folder.
     Look there with Git which copies still stand as `.claude/worktrees/agent-<agentId>`, by each `agentId` in `checks`,
     whether the work's branch does, which bears its name where `branch` is `null`, and which of them hold commits that the
     main branch lacks, or changes in no commit. Where the project's folder is gone, say that you could not look.
2. **Ask once,** with the ask tool. The dialog hides what you write before it, so the question itself names:
   - what goes, each work by its name, and the folder it lies in;
   - that their answers and the reports lie nowhere else, so they first copy what they want to keep;
   - what stays: their files, their Git commits, published pages and what is on GitHub, and by its name each copy and
     branch with work that is nowhere else.

   The answers are "Delete it" and "Delete nothing". For everything they are "Delete everything", "Delete the works, keep
   my settings", which keeps `my-settings.json` and `approvals.json`, and "Delete nothing". Where you have no ask tool,
   ask in your reply and wait. After any other answer delete nothing, and go by their words.
3. **Delete after the yes.** Write out each path whole, with no `*` and no variable. Of a work delete all else in its
   folder first, then `work.json`, then the empty folder, so that a second try finds what a first one left. For everything
   the rest you have shown follows, and at last orchestra's folder if it is empty. Where something cannot be deleted, as a
   file another program holds open, stop and name it. The same command takes the rest later.
4. **Look again, and say what is gone and what stays.** Name each copy and branch, and offer to delete it. On Windows
   delete each link in a copy before the copy, since `git worktree remove` empties the folder a link leads to. After "Delete
   everything" say that orchestra itself is still installed, and give them step 2 of "Remove orchestra" in
   `${CLAUDE_PLUGIN_ROOT}/docs/safety.md`.
