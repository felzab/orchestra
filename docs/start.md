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
> 3. Checked the simple way, as the sums are few and you see them all on one page: one agent that built
>    none of it checks all of it once.
> 4. At the end it goes into your main version on this computer, and nothing goes online.

A last point says how long such works took, at first in trials of orchestra itself.

**What your yes means:**

- Claude builds the page. Claude Code may still ask whether it may run a command or change a file.
- The agent, a further Claude, checks it. Claude mends the faults it finds, or names them to you.
- The page goes into your main version, the finished state of your files. You are asked again only where
  the check left something serious open.
- Where the folder has no version history yet, Claude sets one up with Git, a free program.

After a no your folder stays as it is. At the end comes the closing message: what you have now, what you
need to do, and what is good to know, such as what nobody checked.

## When Claude Code alone is the better choice

Two sentences: for one mechanical change in many files, and for many small tasks that have nothing to do
with each other.

## Your very first start

The questions that come once, before those on your work: up to six on how orchestra works for you, and,
where it applies, one on a folder that a service keeps in sync or on Git where this computer lacks it.

## The questions before the work

One dialog of at most four questions, the last one whether to build; a wish that changes only words or a
look goes without, and so does a request that already says yes; in a folder without a version history the
yes also sets one up with Git, and what that is.

## How a question reaches you

In a dialog, or on a page where you have to see something to judge it; the recommended answer is marked,
and you can always answer in your own words.

## When Claude makes a plan first

The three cases: the work is too large for one conversation, a part of it has to wait for something, or
you ask for a plan or a review; then you say yes to the plan.

## How thoroughly it is checked

The two levels, `simple` and `thorough`, what each one does, which one Claude takes when, and the words
with which you change it.

## While Claude works

What you see, what agents do meanwhile, and that Claude Code may ask for your permission on the way, with
the mode that spares you that.

## When it will be done

`/orchestra:status` names the likely end, and `/orchestra:estimate` also looks for what would bring it
forward; the end of your first two works rests on trials of orchestra, and a first work with a plan names
none before something was measured.

## When your week's allowance runs low

No new agent starts once the share you set is used; what you are told then, and how you go on: with a
message after the week has begun anew, by itself where you chose that, or at once with the words "run to
the limit".

## Changing course or stopping

Write what should be different, or stop: first the stop button, or `Esc` in a terminal, which ends what
Claude is doing, and then `/orchestra:stop`, which ends the agents and keeps their work.

## When you leave

`/orchestra:away` lets the work go on without you until your next message, unless that one says that you
stay away or wishes a good night; the two switches that make your phone ring, **Push when Claude decides**
and **Push when actions required**.

## The closing message

Its three parts, where the finished work lies now, and, after a work with a plan, how to get the full
version.

## A further wish

You write it in the same conversation; Claude builds it, has it checked where it needs that, and closes
with a new message.

## Taking something back

You tell Claude what to take back, and for a part of a work with a plan there is `/orchestra:do undo`.

## Going on another day

You type `/orchestra:start` in the same folder, with nothing behind it, and Claude goes on with what waits
there.

## Another conversation, computer or account

One conversation works in a folder at a time, the one in which you last typed `/orchestra:start`; how a
work moves to another computer; and the steps to another account: `/orchestra:switch`, then **Log out** in
the desktop app's menu or `/login` in a terminal, then `/orchestra:start`.
