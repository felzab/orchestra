# Your first task

You type one command and say what you want, in your own words. Claude asks what it cannot know, does the work, has it
checked, and tells you at the end what you have. [README](../README.md#install) says how to install orchestra.

Here is a small task from start to end. A club was away for a weekend, and two lists in a folder say who came and who
paid for what. Somebody opens that folder in Claude Code and types:

> `/orchestra:start` I want to see who still owes money after our weekend away and who gets some back.
> Make me one page that I can open with a double click. The names and the costs are in the two lists here.

**What comes back** is a dialog. Claude has read both lists by then and asks only what they do not say, each question
with a recommended answer. Your very first start asks a few questions about orchestra before that.

> Tom stayed one night and the others two. Does he pay less for the hostel?

**The last question is whether to begin,** in words like these:

> Shall I build this?
> 1. You get one page that shows who owes how much, who gets money back and how each sum comes about.
> 2. I take for granted that nobody has paid anything back yet.
> 3. An agent that made none of it works out each sum anew.
> 4. It takes about ten minutes and less than 1 % of your week. This window stays open and the computer awake.
> 5. The page then lies in your folder, and nothing goes online. I also set up Git here, a free program already on
>    your computer, so that earlier versions of your files can come back. It changes none of them.

The time and the share of your week are estimates.

**What your yes means:**

- Claude builds the page. Claude Code may still ask whether it may run a command or change a file.
- The agent, a further Claude, checks it. Claude corrects the mistakes it finds, or names them to you.
- The finished page then lies in your folder, beside the files you had. You are asked again only where the check left
  something serious open.
- Git keeps the earlier states of your files in a hidden folder beside them.

After a no your folder stays as it is. At the end comes the closing message: what you have now, what you need to do,
what the check tried, and what nobody checked.

## When Claude Code alone is the better choice

Take Claude Code without orchestra for one small thing that you can check at a glance, such as one figure in a table.
Do the same for one mechanical change in many files, and for many small tasks that have nothing to do with each other.

For a very large work nobody has shown yet that orchestra gives a better result than Claude Code with one check at the end.

## Your very first start

Claude asks up to three short questions about orchestra, all in one dialog, such as how far your weekly limit may be used
up before orchestra stops. `/orchestra:setup` changes [your answers](configuration.md) later.

If the computer lacks Git, Claude says so first. On Windows and on a Mac it offers to install it. If a service such as
OneDrive syncs the folder, Claude offers to work in a copy, since such a service can damage what Git keeps. Give each task a
folder of its own: in your home folder, or directly in Desktop, Documents or Downloads, orchestra builds nothing.

## Questions

You can always answer in your own words. Where you have to see something to judge it, or many questions wait at once, they
come on a page. Answer there and press the button once: all answers go to Claude together. Where the page says that it
copied them, paste them into the conversation. [The setting `publishPages`](configuration.md#the-settings) puts such pages
on your Claude account, so that you can open them on your phone and go on there with what you began on the computer.

A change of a few words, or of a single thing of the look where a mistake shows at once, needs no check and no question but
the one to set up Git. Claude then tells you that nobody checked it. What you did not ask for, Claude offers and does not
build. Drafts of a look come if you ask for them; where the whole look is new, Claude offers them.

If you want to look at the result before it goes in with your other files, write that into your request. Where your project
takes in changes by pull requests, so that somebody can look at each one first, the work stays on a Git branch, a line of
versions of its own, and Claude offers to open the pull request.

## Plans, large works and reviews

**If you want to see a plan first,** say so. Claude writes you the steps and what each brings, and builds after your yes.

**A large work,** of more than about 7,000 changed lines of text or code, goes in parts. Claude names them to you, and fresh
agents check all of it once, after the last part.

**A work of more than about 25,000 lines** goes in stages of about 20,000. Each is checked and finished by itself, and
Claude begins the next one right after it. What has to wait, such as for an answer from somebody else, is a stage too: once
it can go on, type `/orchestra:start`, which finds what comes next.

**A review** of something you have, such as a program or a manual, gives you a list of what is wrong, the weightiest first. It
covers all that you name, tests and documents too, with as many agents as that takes. Nothing is changed before you say so.
Where a project is very large and you did not ask for all of it, Claude first asks whether all of it is to be read.

## How thoroughly it is checked

- **Simple:** one agent that made none of it checks everything.
- **Thorough:** a second agent also looks for the one mistake that would do the most harm. This is for where a mistake
  could do real harm that nobody would see in time, or that could not be undone, such as wrong money or lost data.

Claude chooses and tells you. To change it, say "check it thoroughly" or "simple is enough", or
[set one of them for all your works](configuration.md#change-a-setting).

Above about 5,000 changed lines one more agent joins at either level. Before all of them another one reads only how the work
is made: what stands in it twice, what goes round a problem and does not solve it, and what nobody needs. In a smaller work
that happens where you ask for the best code.

## While Claude works

You need not do anything. Claude writes when the check begins and where it needs you, and is silent in between, in a large
work for hours. To know how far it is, just ask, in your own language: Claude answers as soon as the step that runs is done.

Claude Code may ask for your permission at many steps. Its auto mode spares you most of that: choose it under the prompt box
or, in a terminal, with `Shift+Tab`.

- `/orchestra:status` says what waits for you, who checked the work, how much of your week is used and what is broken. It
  answers in English.
- `/orchestra:estimate` says when the work will probably be done, what is left and what would make it faster. The time is
  Claude's guess.

A command that you type while Claude is working waits until its turn has ended. Your phone shows no list of
[the commands](commands.md), so type each one out whole.

## When your week runs low

Once you have used the share of your weekly limit that you set, no new work begins. Agents that run finish, and Claude keeps
what it built in Git, ends its turn and tells you that the rest waits. A work that is built to its end may still send out its
check, up to two percent of the week above your share, but never at the limit itself.

Write a message once the new week has begun, and the work goes on. If the conversation is closed by then, type
`/orchestra:start` in a new one. To go on at once, say "run to the limit": that holds for this work alone.

## Changing course or stopping

Write at any time what should be different. To stop, first press the stop button, or `Esc` in a terminal. That ends what
Claude is doing, and in some places its agents too. Then type `/orchestra:stop`, which ends all of them. What is built stays
as it is, and nothing new starts until you type `/orchestra:start` or tell Claude to go on.

To give a work up, say so. Claude puts your folder back as it was before and tells you where Git keeps what was built.

## When you leave

Tell Claude that you are about to go: it asks at once for what the work will still need from you. Choose auto mode, since in
the other modes much of the work needs your permission. Then press **I'm leaving, keep working without me** above the message
box. The work goes on, as long as this computer stays awake and the conversation stays open.

- **Questions** are kept for you. Where it can be undone, Claude builds on by what it recommends and names that to you
  afterwards.
- **Requests for permission** are refused and listed. With a Team or Enterprise account, or where an organization manages
  Claude Code, they may wait for you instead. The answer to the button says so.
- **Your five-hour limit** ends a turn wherever it is. The work goes on by itself a few minutes after the reset,
  if the conversation is still open. The desktop app can pause a quiet one by itself: one message then lets it go on.
- **You count as away until you press I'm back,** whatever you write, and also when the work has ended.

The button acts at once. `/orchestra:away` and `/orchestra:back` do the same, but wait while Claude is working. What you type
behind either goes to Claude. Orchestra starts nothing at an hour you set; Claude Code's own
[scheduled tasks](https://code.claude.com/docs/en/scheduled-tasks) do.

To hear on your phone when nothing goes on without you, use Claude Code's
[messages to your phone](https://code.claude.com/docs/en/remote-control#mobile-push-notifications). The first time you leave
during a work, the answer to the button says how to switch them on where you work.

## After the closing message

Write in the same conversation what should be different, or ask what exactly was checked. To take something back, tell Claude
what, and it does so with Git.

## Another day, computer or account

**On another day,** open a conversation in the same folder and type `/orchestra:start` alone. Claude goes on with what waits
there. Where several works wait, it asks which one. For something new, type your wish behind the command.

**One conversation at a time** works on a work: the one in which you last typed `/orchestra:start`. Where Claude is still at
work in another one, you are asked first. A new work that builds something stops the one that another conversation builds in
the same folder, and nothing that one saved is lost. A review or a question stops nothing. To build two works at the same
time, give the second a folder of its own: switch on **Worktree** in the app, or start `claude --worktree <name>` in a
terminal. If that work cannot go in with your other files from there, Claude gives you one sentence to write in the first
folder. Write it there before you close the second conversation.

**On another computer** a work is not there by itself. Copy two folders to the same places there: your project's, and
the work's own in `works`, [where orchestra keeps its files](state.md#where-the-files-are). If the project lies in another
place there, [write the new one into the work](state.md#the-projects-folder-was-moved-or-renamed). Then type `/orchestra:start`.

**With another Claude account** the work stays yours:

1. Type `/orchestra:stop finish`. Agents that run finish, and nothing new begins. The answer says whether you can change now,
   and where an agent still ran, a notice and Claude tell you once it has ended. While Claude is working, write "finish this
   step, I want to change the account" instead, since a command waits.
2. In the desktop app choose **Log out** in the app's menu and sign in anew. In a terminal type `/login`.
3. Type `/orchestra:start`, in the app in a new conversation in the same folder.

The app, a terminal and WSL, the Linux inside Windows, are each signed in for themselves, so change the account where you
work.
