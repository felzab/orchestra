# The review of a session

Read this once the plan stands, before the session's first order goes out. It gives the stages of the
review as orders, and how a finding is taken up.

Each order is one call of `brief` with `item`, `job` and `notes`, and then the `Agent` call it returns.
The jobs whose names open with `review-`, and `check-finding`, have no page of their own, so the notes
say what to look for.

An order that is about no single item goes on the review's own item. Add it with `plan` when the first
such order is due: no paths, and one requirement, "Each agent of the review read, used or checked all
its order names", with the source `derived: the review` and a proof of the kind `reading`: the accepted
reports on this item, since no command can tell what an agent read. An agent that left something out
answers "met in part" and names it, and that part goes to one more agent. What this one leaves too, the
person is told. Once all are judged, enter the reports with `prove`.

## The stages

Stages 1 to 3, 7 and 8 run at every level. `normal` adds stage 4 and, where there is more than one
item, one reader at stage 5. `thorough` runs them all.

**1 · The order.** `plan-show` ends with exit code 0 before the first writer goes out. Each item goes
out with the job `build`.

**2 · The author.** The writer runs the checks its item names and answers each requirement. Where its
report shows a check that fails, send it back before anybody reads the change.

**3 · The tools.** After each wave of landings run `gate` on the merged result. Run there each proof that
is a command, a test or a driven run too, yourself or by an order with the job `proof`, and enter it
with `prove`.

**4 · The reading of an item,** once its report is accepted and before `land`, or for a change of your
own once `land` has recorded it. The job is `review-code`, or `review-words` where every path is text
for readers. For an item with both, the notes of `review-code` also name `writing.md` beside this page.
At `thorough` two readers go out, neither told of the other, where the item touches sign-in, payments,
stored data, security or what cannot be undone, or where its change holds more than 1,000 changed
lines. In the first case one agent with the job `exercise` also uses it before it lands. The notes give:

- the diff, the writer's tree, and in quotes what its report calls its riskiest line and not tested;
- the questions: Does the change do each statement? Would the named evidence fail without it? Is there
  a fault in its logic, in what it hands to other parts, in stored data or in security? What the request
  does not mention, judge by what a reasonable person using it expects.

**5 · The reading of the whole,** once, when the last item has landed and `gate` has passed. Nobody
reads again line by line what stage 4 covered.

- `review-intent`, one for each flow that runs through two or more items, and one for every item and
  changed file on no such flow. A flow is one thing somebody does with the result, from the first step
  to the last outcome, such as "cancel an order and get the money back", however long it is. The notes
  name the flow with its items, `request.md`, `plan.json`, `amendments.jsonl` and `rulings.jsonl` in the
  work's folder, the project's goals and what was done by hand, and ask: What is missing? What did nobody
  ask for? What differs from the plan with no amendment?
- `review-code`, one, for how the items fit together, above all where flows meet: what one leaves
  behind and another finds.
- `review-words`, one, for everything a person reads and the commit messages, private names and
  passwords among what it looks for.
- `review-proof`, one: Could each test fail, and does it see what no other sees? Does the change work
  on another system, in another permission mode and with another version of its tools? Where they
  apply, also whether people with a disability can use it, whether the sources of a research hold, and
  a measurement of what has to be fast.

At `normal` one `review-code` reader takes the second point, the questions of the first and the commit
messages. With one item its reader at stage 4 takes these questions and the messages.

**6 · The exercise,** beside stage 5: the job `exercise`, one agent for each flow that has a reader and
one for all the rest, none told what a reader found. Where the change has a face, the notes ask for its
look and its use by keyboard too. After a fix, only the flow it touched is used again.

**7 · The fix,** wherever there are findings: the last section of this page.

**8 · The person.** Each change they can see is one item to approve in a call of `show`, with its before
and after, all of one wave together. A fix that only restores what was clearly intended is told in one
line. Their "change" goes into the ledger as a finding, in their words.

**9 · The end of a work of several sessions,** where one of them went at `thorough`. First one agent
with the job `proof` runs each earlier requirement's command again on the final result. Then two with
the job `review-intent`, who built none of it, read it: one against the request and every ruling, one
for what nobody asked for. At every level such a work ends with one page by `show`: each thing the
person asked for, in their words, what answers it, where to see it, and "fits" or "change".

**A work of one item at `thorough`** has three agents in place of stages 4 to 6: `review-code` or
`review-words`, `review-proof` and `exercise`. Both readers get the questions of stage 4, the first also
those on fit and words, the second also those of `review-intent` and `review-proof`.

**A review of a change that exists** has the parts you cut it into as its items. Its findings are the
result: nothing is fixed before the person says so.

## What the readers read

A reviewer has no shell, so write what it needs into the session's scratchpad first, and name the paths
in the notes.

- For stage 4: `git diff <session's branch>...<writer's branch>`.
- For stages 5 and 9 a copy that stays as it is while work goes on:
  `git worktree add --detach <scratchpad>/review <commit>`, with `git diff` and `git log` from the commit
  the session began at to that one. Once the stage is judged, `git worktree remove` takes the copy away.
- An agent with a tree of its own is told to run `git checkout --detach <commit>` there first.

## How a finding is taken up

A finding carries its proof, a command or a quoted passage. `judge` enters it in the ledger, and
`settle` gives it the item that fixes it, or closes it.

**It is fixed in this session,** a minor one too, unless K11 has you ask first. Whoever repairs it, you
included, confirms its proof in one command before changing anything. For one marked `unproven` they
first make such a proof. Where the proof does not hold, they change nothing and hand it back to you.

- Before its item lands, the writer repairs it: send a message with the report's path and the finding's
  number. After that, one order with the job `fix` for each cause, on the item it corrects.
- The reader who found it reads the fix before it lands: send a message with the fix's diff, and have it
  say of each finding whether it is closed.
- No item lands with an important finding open. After as many rounds of fix and reading on one item as
  `reviewFixRounds` says, ask the person: another round, or accept what is left.

**A second reader goes to one case alone:** a finding that is not of class `optional` and that you are
about to close as no defect. Order one agent with the job `check-finding` for all that stand so at that
moment, and close them only where it refutes them.

**A suggestion, a finding of class `optional`,** claims no fault. Have it done where it corrects or
trims the work, ask the person where it would add something, or turn it down yourself, with no second
reader: close it with `settle` and give your reason there.
