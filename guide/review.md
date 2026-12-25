# The review of a session

Read this once the plan stands, before the session's first order goes out. Who reads at each stage, when and
by which call, the description of `review` says. This page holds what you do before, between and after.

## Around the readings

**Before the first writer goes out** `plan-show` ends with exit code 0. Each item you do not build yourself
goes out by `brief` with the job `build`.

**A writer's report** that shows a check that fails goes back to the writer before anybody reads the change.

**After each wave of landings** run `gate` on the merged result. Run there each proof that can be run too,
whatever its kind, yourself or by an order with the job `proof`, and enter it with `prove`. Enter a proof
that is a reading once its reader's report is judged and the item has landed.

**A change of your own** to more than texts you use before you call `review` for it: once as a person would
and once wrongly, both entered with `prove`. Until then it is refused.

**A stage you opened in vain** you close by `review` with `end`, which works at once where nobody has gone
out for it.

**An agent that stopped because its tree stood at another commit** than its order names has judged nothing.
Close with `settle` the entries its report left as `moot`, with the two commits as evidence, and only then
call `review` for that stage again.

**Each change they can see** is one item to approve in a call of `show`, with its before and after, all of
one wave together. A fix that only restores what was clearly intended is told in one line and asks nothing.
Their "change" you open with `settle` as one finding that holds their note word for word, and it is fixed as
below.

**At the end of a work of several sessions,** where `review` has its stage `final`, one agent with the job
`proof` first runs each earlier requirement's command again on the final result. Its order is on an item of
its own with `stage` at `final` and no requirement, and its notes name those proofs. Where no earlier proof is
a command, nobody goes out for this.

**A review of a change that exists** has its parts as the items of its plan. Its findings are the result,
each handed over as it stands, one marked `unproven` with that mark: nothing is fixed before the person says so.

**Where the result is in no commit,** as with research, an answer or a folder without Git, an item goes out
with the job that fits it, and `gate` and `land` fall away. The result is the files its judged reports name
as that.

## How a finding is taken up

A finding carries its proof, a command or a quoted passage. `judge` enters it in the ledger, and
`settle` closes it or, before the repair begins, gives it the item whose next landing closes it.

**It is fixed in this session,** a minor one too, unless K11 has you ask first. Whoever repairs it, you
included, confirms its proof in one command before changing anything. For one marked `unproven` they
first make such a proof. Where the proof does not hold, they change nothing and hand it back to you.

- Before its item lands, the writer repairs it. Wait until every reader of the item has reported, then send
  the writer all findings in one message, each with its report's path and its number.
- After that, one order with the job `fix` for each cause, on the item it corrects, whose requirements are
  then proven again. Only what belongs to no item gets one of its own, with a requirement such as
  `derived: L-7` and its proof.
- What an agent met beside its task `judge` enters too. Another agent repairs it, never the one that met it.
- Your own change you repair yourself, commit and record with `land`.
- Each fix is read by whoever found the fault, by `review` with `fix`. At `thorough` the flow it touched is
  then tried out again, by the stage `exercise` with `item` and `flow`.

**A second agent goes to one case alone:** a finding that is not of class `optional`, one without a class
among them, and that you are about to close as no defect. Order one with the job `check-finding` for all that
stand so at that moment, on the item the finding is about, or one of them. The notes name each finding by its
id in the ledger, such as L-7, with its report's path and its number, and leave out what you think of it. The
report answers for each id in `verdicts`: close as no defect only what it calls `refuted`, and have fixed what
it calls `confirmed` or `corrected`.

**A suggestion, a finding of class `optional`,** claims no fault. Have it done where it corrects or
trims the work, ask the person where it would add something, or turn it down yourself, with no second
agent: close it with `settle` and give your reason there.
