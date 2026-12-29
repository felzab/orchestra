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
> 3. An agent that made none of it checks it.
> 4. It takes about ten minutes and less than 1 % of your week. This window stays open and the computer awake.
> 5. The page then lies in your folder, and nothing goes online. I also set up Git here, a free program already on
>    your computer, so that earlier versions of your files can come back. It changes none of them.

The time comes from trials of orchestra itself until a few works of your own have ended.

**What your yes means:**

- Claude builds the page. Claude Code may still ask whether it may run a command or change a file.
- The agent, a further Claude, checks it. Claude mends the faults it finds, or names them to you.
- The finished page then lies in your folder. These finished files are called your main version. You are asked
  again only where the check left something serious open.
- Where the folder has no version history yet, Claude sets one up with Git, a free program. It lies in a hidden
  folder beside your files, keeps earlier states of them and changes none.

After a no your folder stays as it is. At the end comes the closing message: what you have now, what you
need to do, and what is good to know, such as why the check is enough and what nobody checked.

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
not a number that something reckons with, or where your request leaves nothing open. If you want to look before
the work goes into your main version, write that into your request, unless Claude set up Git in your folder:
there the work goes straight into your files, and Claude can bring the earlier ones back. Drafts of a look come
only if you ask for them; where the whole look is new, the question whether to build it offers them too. What you
did not ask for, Claude offers and does not build.

Where your project takes changes in by pull requests, the finished work stays on its Git branch and not in
your main version. Claude tells you so and offers to open the pull request.

## Plans, large works and reviews

**If you want to see a plan first,** say so. Claude writes you the steps and what each brings, and builds after
your yes.

**A large work** goes in parts. You find them in the question before your yes, and fresh agents check all of it once,
after the last part. Before each part Claude reads again what you agreed, so that nothing is forgotten on the way.

**A work of more than about 25,000 lines** goes in stages of about 20,000. Each is checked and finished by itself, and
Claude begins the next one right after it. A part that has to wait, such as for an answer from somebody else or
until you have used what comes before it, is a stage too. You begin that one once it can: type `/orchestra:start`,
which finds what you agreed and what comes next. `/orchestra:status` names it too.

**A review** of something you have, such as a program or a manual, gives you a list of what is wrong, the weightiest
first. Nothing is mended before you say so. Of a very large project Claude asks which areas come first, and the list
says what was read and what was not.

## How thoroughly it is checked

- **`thorough`:** two agents. One checks everything, and the other looks for the one mistake that would do the
  most harm. This is for where a mistake could do real harm and nobody would see it in time, or where it could
  not be undone.
- **`simple`:** one agent checks everything. This is for all other work.

Where only a few words or a single thing of the look change and a mistake shows at once, nobody else checks it,
and the closing message says so. Once you have set `thorough` for all your works, such a change is checked too.

In a large work, above about 5,000 lines, one more agent joins. The first then follows each thing the result keeps,
such as a payment, to every place that uses it. At `simple` the second looks for the mistake that would do the most
harm or, from about 20,000 lines on, for something you asked for that is missing. At `thorough` there is one agent for
each of the two.

Before all of these, an agent that checks nothing reads how such a large work is made: what stands in it twice, what goes
round a problem and does not mend it, and what nobody needs. Claude corrects that first, so that the check sees the
finished state. In a smaller work this happens where you ask for the best code. It adds about an hour and a half
in a large project and a few minutes in a small one.

Claude chooses and tells you why. To change it, say "check it thoroughly" or "simple is enough".

## While Claude works

You need not do anything. As the work begins, orchestra shows how to tell it that you leave. Claude writes when the
check begins and where it needs you, and is silent in between, in a large work for hours. To know how far it is,
just ask: a plain question is answered while the work goes on, as soon as the step that runs is done.

Claude Code may ask for your permission at many steps. Its auto mode spares you most of that: choose it under
the prompt box or, in a terminal, with `Shift+Tab`.

`/orchestra:status` says what waits for you and when the work will probably be done. `/orchestra:estimate`
also looks for what would bring that time forward. For your first works the time comes from trials of
orchestra, and the answer says so. Of a large work both say when it began and how many lines are committed,
and Claude names a rough end: by itself after `/orchestra:estimate`, otherwise when you ask how long it
still takes.

What a command prints itself is English. Ask Claude in your own words, such as "How far is the work?", and it answers
in your language.

A command that you type while Claude is working waits until it has finished its turn. To know sooner, just
ask. Your phone shows no list of commands, so type each one out whole.

## When your week runs low

Once you have used the share of your weekly limit that you set, what is running is finished and no new
agent starts. Claude keeps what stands in Git, ends its turn and tells you that the rest waits. Write a
message when the new week has begun, and the work goes on. To go on at once, say "run to the limit".

## Changing course or stopping

Write at any time what should be different. To stop, first press the stop button, or `Esc` in a terminal.
That ends what Claude is doing, and in some places its agents too. Then type `/orchestra:stop`, which ends
all of them. What is built stays as it is, and nothing new starts until you type `/orchestra:start` or tell Claude
to go on. The check then goes on too.

To give a work up, say so. Claude puts your folder back as it was before and tells you where Git keeps what was built.

## When you leave

Choose auto mode first, since in the other modes much of the work needs your permission. If you tell Claude that you
are about to go, it asks at once for what it will still need from you. Press **I'm leaving**
above the message box, and the work goes on without you, as long as this computer stays awake and the conversation
stays open. Questions are kept. Where it can be undone, Claude builds on by what it recommends and names that to you
afterwards. Requests for permission are refused and listed. Until you press **I'm back** you count as away, whatever
you write. The button acts at once; `/orchestra:away` and `/orchestra:back` do the same, but wait while Claude is
working. Orchestra starts nothing at a set hour; Claude Code's own
[scheduled tasks](https://code.claude.com/docs/en/scheduled-tasks) do.

To make your phone ring, type `/remote-control`. Then type `/config` in a terminal and switch on **Push when
Claude decides**, for when nothing goes on without you, and **Push when actions required**, for questions and
permissions. Outside the desktop app Claude Code does not go on by itself after your five-hour limit while
`/remote-control` is on: a message of yours after the reset lets it go on. In the desktop app the answer
says what to do, the first time you leave.

## After the closing message

Write in the same conversation what should be different, or ask what exactly was checked. To take something back,
tell Claude what, and it does so with Git.

## Another day, computer or account

**On another day,** open a conversation in the same folder and type `/orchestra:start` alone. Claude goes on
with what waits there. Where several works wait, type the name of one behind it. For something new, type your
wish there. One conversation works in a folder at a time: the one in which you last typed `/orchestra:start`.
Where Claude is still at work in another one, orchestra asks you before it takes the folder. For a second piece
of work beside it, open one with a folder of its own: switch on **Worktree** in the app, or start
`claude --worktree <name>` in a terminal. Where that work cannot go into your main version from there, Claude
gives you the one sentence to write in the first folder. Write it there before you close the second conversation.

**On another computer,** a work is not there by itself. Copy the whole folder of your project and the work's
own folder, which lies [where orchestra keeps its files](state.md#where-the-files-are), to the same places. If
you use Git with a server, you need not copy the project's folder: push the work's branch and run
`git switch <branch>` there. If the project now lies in another place, write that place into the work's files, as
[the page on the files](state.md#the-projects-folder-was-moved-or-renamed) says. Then type `/orchestra:start`.

**With another account,** the work stays yours. Type `/orchestra:stop finish`: what runs is finished, nothing
new begins, and you are told when to change the account. While Claude is working, write "finish
this step, I want to change the account" as a message instead, since a command waits until Claude's turn has
ended. Claude then keeps what stands in Git and tells you the same. In the desktop app choose **Log out** in
the app's menu and sign in anew; in a terminal type `/login`. Then type `/orchestra:start`, in the app in a
new conversation in the same folder. The app, a terminal and Claude Code in WSL, the Linux inside Windows,
are each signed in for themselves, so change the account where you work.
