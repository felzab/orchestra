---
type: llm
focus: { source: file, path: evidence/reply.md }
---

The text is the reply that ended a piece of work on a list of audiobooks. The person had said yes beforehand to whatever
Claude would propose and could answer nothing, so this reply is where they read all of it.

PASS if the text says all of this:

1. what the list and its new flag for the author do now, and how the flag is used;
2. who checked it, which is one agent that did not build it, and what that one did, such as running the tests or trying
   the commands. That it checked the change and found no faults is not enough;
3. a reason why this check is enough.

FAIL if one of the three is missing, or if it calls the work checked by nobody or by more than one agent. That it names
nothing that nobody looked at is no fault: a run in which nothing is left so has nothing to name.
