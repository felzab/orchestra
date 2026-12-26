# Your first session

You type one command and say what you want, in your own words. Claude asks what it cannot know, builds
it, has it checked, and tells you at the end what you have. [README](../README.md) says how to install
orchestra.

Here is a small one from start to end. A club was away for a weekend, and two lists in a folder say who
came and who paid for what. Somebody opens that folder in Claude Code and types:

> `/orchestra:start` I want to see who still owes money after our weekend away and who gets some back.
> Make me one page that I can open with a double click. The names and the costs are in the two lists here.

**What comes back** is one dialog. Claude has read both lists by then and asks only what they do not say,
in words like these:

> Tom stayed one night and the others two. Does he pay less for the hostel?
>
> How much does a child pay?

**The last question is always whether to build it:**

> Shall I build this? You get one page that shows who owes how much, who gets money back and how each
> sum comes about. I take for granted that nobody has paid anything back yet. It is checked thoroughly,
> since a wrong sum would cost somebody money. At the end it goes into your main version on this
> computer, and nothing goes online.

With it stands how long such work takes and what is known of its share of your week's allowance.

**Your yes covers everything up to the end:**

- Claude builds the page.
- Agents check it: further Claudes that built none of it. Claude mends the faults they find, or names
  them to you.
- The page goes into your main version, the finished state of your files, which Git mostly calls `main`.
  You are asked again only where the check left something serious open.

After a no nothing is built, and you say what should be different. At the end comes the closing message:
what you have now, what you need to do, and what nobody checked.

## When Claude Code alone is the better choice

Two sentences: for one mechanical change in many files, and for many small tasks that have nothing to do
with each other.

## Your very first start

The questions that come once, before those on your work: up to six on how orchestra works for you, and,
where it applies, one on a folder that a service keeps in sync or on Git where it is missing.

## The questions before the work

One dialog of at most four questions, the last one whether to build; a wish that changes only words or a
look goes without, and so does a request that already says yes.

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

Its three parts, where the finished work lies now, and how to get the full version.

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
work moves to another computer; and the steps to another account, from `/orchestra:switch` on.
