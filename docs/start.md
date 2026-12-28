# Your first session

You type one command and say what you want, in your own words. Claude asks what it cannot know, builds
it, has it checked, and tells you at the end what you have. [README](../README.md) says how to install
orchestra.

Here is a small one from start to end. A club was away for a weekend, and two lists in a folder say who
came and who paid for what. Somebody opens that folder in Claude Code and types:

> `/orchestra:start` I want to see who still owes money after our weekend away and who gets some back.
> Make me one page that I can open with a double click. The names and the costs are in the two lists here.

**What comes back** is a dialog. Claude has read both lists by then and asks only what they do not say,
each question with a recommended answer. Your very first start asks a few questions about orchestra first.

> Tom stayed one night and the others two. Does he pay less for the hostel?

**The last question is whether to build it,** in words like these:

> Shall I build this?
> 1. You get one page that shows who owes how much, who gets money back and how each sum comes about.
> 2. I take for granted that nobody has paid anything back yet.
> 3. An agent that made none of it works out every sum once more. That is enough, as the sums are few and
>    you see them all on one page.
> 4. The finished page then lies in your folder on this computer, and nothing goes online.

A last point says how long such works took, at first in trials of orchestra itself.

**What your yes means:**

- Claude builds the page. Claude Code may still ask whether it may run a command or change a file.
- The agent, a further Claude, checks it. Claude mends the faults it finds, or names them to you.
- The finished page then lies in your folder. These finished files are called your main version. You are asked
  again only where the check left something serious open.
- Where the folder has no version history yet, Claude sets one up with Git, a free program. It lies in a hidden
  folder beside your files, keeps earlier states of them and changes none.

After a no your folder stays as it is. At the end comes the closing message: what you have now, what you
need to do, and what is good to know, such as what nobody checked.

## When Claude Code alone is the better choice

Take Claude Code without orchestra for one mechanical change in many files. Do the same for many small tasks
that have nothing to do with each other, and for one small thing that you can check at a glance, such as one
figure in a table.

## Your very first start

Claude asks up to four short questions about orchestra, all in one dialog, such as how far your weekly
allowance may be used up before orchestra stops. `/orchestra:setup` changes your answers later, and which
Claude model the agents use. If the computer lacks Git, or a service such as OneDrive syncs the folder, Claude
says so first and offers a way out.

## Questions and answers

You can always answer in your own words. Where you have to see something to judge it, the question comes on
a page, which marks the recommended answer too.

Nothing is asked where only a few words or a single thing of the look change and a mistake shows at once, but
not a number that something reckons with, or where your request leaves nothing open. If you want to look before the work goes into your main version, write
that into your request, unless Claude set up Git in your folder: there the work goes straight into your files,
and Claude can bring the earlier ones back. Drafts of a look come only if you ask for them; where the whole
look is new, the question whether to build it offers them too. What you did not ask for, Claude offers and
does not build.

Where your project takes changes in by pull requests, the finished work stays on its Git branch and not in
your main version. Claude tells you so and offers to open the pull request.

## When Claude makes a plan first

Claude does so where a part has to wait for something, where you ask for a review of more than a few pages, or
where you want several agents to build side by side. It tells you the plan, and nothing is built before your
yes. Where a whole conversation went into the plan, building does not begin with your yes either, but once you
type `/clear` and then `/orchestra:start`. Claude says so where it asks for the yes.

Such a work takes longer and uses more of your week. At the end you are asked once about a look that is new
to you.

A large work needs no such plan. Claude builds it in parts that you find in the question before your yes, and
fresh agents check all of it once, after the last part. Before each part Claude reads again what you agreed, so
that nothing is forgotten on the way. A work of more than about 25,000 lines goes in stages of about 20,000. Each is
checked and finished by itself, and the next begins in a new conversation: type `/clear` and
then `/orchestra:start`, which finds what you agreed and what comes next. `/orchestra:status` names it too.

If you ask for a plan of any other work, Claude writes you the steps and what each brings, and builds after your
yes. In all else it stays a work without a plan.

## How thoroughly it is checked

- **`thorough`:** two agents. One checks everything, and the other looks for the one mistake that would do the
  most harm. This is for where a mistake could do real harm and nobody would see it in time, or where it could
  not be undone.
- **`simple`:** one agent checks everything. This is for all other work.

Where only a few words or a single thing of the look change and a mistake shows at once, nobody else checks it,
and the closing message says so.

In a large work, above about 5,000 lines, one more agent joins. The first then follows each thing the result keeps,
such as a payment, to every place that uses it. At `simple` the second looks for the mistake that would do the most
harm or, from about 20,000 lines on, for something you asked for that is missing. At `thorough` there is one agent for
each of the two.

Claude chooses and tells you why. To change it, say "check it thoroughly" or "simple is enough". A work with
a plan is always checked at `thorough`. Where that plan has several parts, agents check each part and then
the whole, so many more than two.

## While Claude works

You need not do anything. Claude writes when it goes on to the next step, such as the check, and may be silent
for a quarter of an hour before that. To know how far it is, just ask: a plain question is answered while the work
goes on, as soon as the step that runs is done.

Claude Code may ask for your permission at many steps. Its auto mode spares you most of that: choose it under
the prompt box or, in a terminal, with `Shift+Tab`.

`/orchestra:status` says what waits for you and when the work will probably be done. `/orchestra:estimate`
also looks for what would bring that time forward. For your first works the time comes from trials of
orchestra, and the answer says so. Of a large work both say when it began and how many lines are committed,
and Claude names a rough end: by itself after `/orchestra:estimate`, otherwise when you ask how long it still
takes. A plan of several parts gets no time before something was measured.

What a command prints itself is English, also the question of `/orchestra:remove`. Ask Claude in your own
words, such as "How far is the work?", and it answers in your language.

A command that you type while Claude is working waits until it has finished its turn. To know sooner, just
ask. Your phone shows no list of commands, so type each one out whole.

## When your week runs low

Once you have used the share of your weekly limit that you set, what is running is finished and no new
agent starts. Where Claude builds the work itself, it keeps what stands in Git, ends its turn and tells you
that the rest waits. Write a message when the new week has begun, and the work goes on. To go on at once, say
"run to the limit".

## Changing course or stopping

Write at any time what should be different. To stop, first press the stop button, or `Esc` in a terminal.
That ends what Claude is doing, and in some places its agents too. Then type `/orchestra:stop`, which ends
all of them and keeps their work. Nothing new starts until you type `/orchestra:start` or tell Claude to go on.

## When you leave

Choose auto mode first, since in the other modes much of the work needs your permission. Type
`/orchestra:away`, and the work goes on without you, as long as this computer stays awake and the
conversation stays open. While Claude is working, write "I'm leaving" as a message instead, and wait for the
answer before you go, since a command waits until Claude's turn has ended. Questions are kept. Where it can
be undone, Claude builds on by what it recommends and names that to you afterwards. Requests for permission
are refused and listed. Your next message ends this, unless it says that you stay away or wishes a good
night. Orchestra starts nothing at a set hour; Claude Code's own
[scheduled tasks](https://code.claude.com/docs/en/scheduled-tasks) do.

To make your phone ring, type `/remote-control`. Then type `/config` in a terminal and switch on **Push when
Claude decides**, for when nothing goes on without you, and **Push when actions required**, for questions and
permissions. Outside the desktop app Claude Code does not go on by itself after your five-hour limit while
`/remote-control` is on: a message of yours after the reset lets it go on. In the desktop app the first
answer to `/orchestra:away` says what to do.

## After the closing message

Write in the same conversation what should be different. After a work with a plan, type `/orchestra:start`
in front of it. "Show me the full version" gives you every detail of such a work.

To take something back, tell Claude what, and it does so with Git. In a work with a plan, `/orchestra:do undo`
takes back the part that was finished last, as long as no other work came behind it.

## Another day, computer or account

**On another day,** open a conversation in the same folder and type `/orchestra:start` alone. Claude goes on
with what waits there. Where several works wait, type the name of one behind it. For something new, type your
wish there. One conversation works in a folder at a time: the one in which you last typed `/orchestra:start`.
For a second piece of work beside it, open one with a folder of its own: switch on **Worktree** in the app, or
start `claude --worktree <name>` in a terminal. Where that work cannot go into your main version from there,
Claude gives you the one sentence to write in the first folder. Write it there before you close the second
conversation.

**On another computer,** a work is not there by itself. Copy the whole folder of your project and the work's
own folder, which lies [where orchestra keeps its files](state.md#where-the-files-are), to the same places. If
you use Git with a server, you need not copy the project's folder: push the work's branch and run
`git switch <branch>` there. If the project now lies in another place, write that place into the work's files, as
[the page on the files](state.md#the-projects-folder-was-moved-or-renamed) says. Then type `/orchestra:start`.

**With another account,** the work stays yours. Type `/orchestra:stop finish`: what runs is finished, nothing
new begins, and you are told when to change the account. While Claude builds the work itself, write "finish
this step, I want to change the account" as a message instead, since a command waits until Claude's turn has
ended. Claude then keeps what stands in Git and tells you the same. In the desktop app choose **Log out** in
the app's menu and sign in anew; in a terminal type `/login`. Then type `/orchestra:start`, in the app in a
new conversation in the same folder. The app, a terminal and Claude Code in WSL, the Linux inside Windows,
are each signed in for themselves, so change the account where you work.
