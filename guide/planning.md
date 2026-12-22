# Planning a work

Read this when a work gets its plan: it takes the request to a plan that sessions can build from.

## Who does what

A plan session has no branch and changes nothing in the project. Its documents lie in `design/` and
`specs/` of the work's folder.

- **Each document has one writer,** with the job `build`, who drafts it in its scratch folder. Judge it
  and put it in place unchanged. What a reader finds goes back to that writer.
- **A study** is a runner's, with the job `research`. **A reader** is a reviewer with the job
  `read-plan`, sent once the draft stands in place.
- `brief` needs an item for each: enter every document and study in the plan, without a requirement.

**The session's level says who reads.** At `quick` nobody does. At `normal` one reader reads the design
once, at step 5, and one each specification, at step 10; no other step has a reader, and you check the
fixes yourself. At `thorough` every reader named below goes out. All other checks stay at each level.

## The twelve steps

Begin a step only once the one before is done and its findings are closed.

1. **The request.** *From* the person's words, which `open` stored in numbered sentences. *Makes* a
   reading of each that asks for something: who does what, and when. *The person* gets one batch of
   questions, on the goal, the limits and how far the work reaches, then the playback. *Check:* the
   person alone.
2. **The inventory.** *From* the sentences, every part of what exists, and the kind of thing it is.
   *Makes* `design/inventory.md`: a row for each aspect to decide, with what "right" means there and who
   decides: the request, research, the person or the design. Add the rows no request names: what the
   platform and its official guidance already provide, tests, how a person recovers, the systems it runs
   on, privacy and security, cost, what it creates and when that goes, documentation, release. *Check:*
   each sentence has a row. At `thorough` a runner who has not seen the inventory lists such a thing's
   aspects from documented practice; what only it names goes in as the gap list. *The person* may look:
   "What would you expect that is not here?"
3. **Research.** *From* the rows marked research. *Makes* a study for each group: facts with sources,
   options with their cost, a recommendation, and what only the person can answer. *Check:* judge each
   report and look up what it rests on.
4. **Directions.** *From* the studies. *Makes* the few choices all else rests on, with their evidence.
   *Check* at `thorough`: a reader says whether each is the person's, has real options and is still open.
   *The person* decides them.
5. **The design.** *From* steps 1 to 4. *Makes*, for each row, the chosen design, what was rejected and
   the evidence; for each choice of step 4 at least two options with their cost, the one that needs
   nothing new first. It starts from the needs, and marks each part of what exists as kept, changed or
   dropped, with the reason. *Check:* each row has its part and each ruling is cited. Then the reader; at
   `thorough` two at once, one for what is wrong and one for what is missing, and both read the fixes. If
   any stay open after `reviewFixRounds` rounds, ask the person.
6. **The person's decisions.** *From* the design's open choices. *Makes* rulings, in batches by subject.
   *Check:* a pick goes into the design. An answer that rejects what a part rests on sends that part back
   to step 5, to a new writer who gets the needs and not the old part; only it is read again.
7. **The requirements.** *From* the design. *Makes* `design/requirements.md`, in the form below. *Check:*
   `plan-show` names no sentence and no ruling, each row has a requirement or a reason for none, and each
   proof can fail. Requirements it names as in no session wait for step 9.
8. **The design is final.** *From* steps 5 to 7. *Makes* a design with no open question. *Check* at
   `thorough`: two new readers, as in step 5, read the whole against the request and every ruling. *The
   person* gets the second playback as the reply that ends the turn: what will be built, under their own
   sentences, ending "what is wrong or missing?". Step 9 waits for their yes.
9. **The cut.** *From* the requirements and what each needs. *Makes* the sessions, as below. *Check:*
   `plan-show` names no requirement and no session.
10. **The specifications.** *From* steps 5, 7 and 9. *Makes* `specs/<session>.md` for each session, in
    the form below; give the session its path with `plan`. *Check:* the reader is asked to build from it,
    and names what it would have to guess and which proof cannot fail.
11. **The plan in plain words.** *From* steps 9 and 10. *Makes* the text of the approval: the cut, the
    forecast, and the person's own steps with their time. *Check* at `thorough`: the first
    specification's reader reads it too.
12. **Approval.** First give up this session's items with `plan`, saying where each result stands;
    `plan-show` then ends with 0. *The person* decides once, through the ask tool, on the text of step 11
    and what the first build session would else ask:
    - Where the folder has no Git, call `begin` again and put in its sentence on Git, or its way on where
      it sets up none there or Git is missing. Say nothing of Git before.
    - Name each command for testing and for preparing a fresh copy that the project's settings lack or
      that has no yes. After the yes hand them to `config`, in the field `project`.

    Then read `ending.md`.

## A requirement

One line for each statement that can fail by itself:

`- <statement> · source: sentence 3, derived: <part> · proof: test: <what shows it> · needs: REQ-4`

- The kinds of proof are `test`, `command`, `driven`, `evaluation`, `reading` and `look`, the last two
  only where no command can decide, and the line says why.
- Where `needs` would name a line of the same file, add it in a later call.

`plan` with the file's path in `from` takes the lines up and writes an id before each. A sentence or
ruling that asks for nothing is marked in its field `context`.

## The cut

Work is one session unless a cut buys something:

- **The later part waits on something outside:** the person's decision, a merge, a release, a deploy, or
  a measurement that decides how it is built.
- **Later parts build on this one,** and the cut has it read and used as a whole before they do.
- **A part can be reviewed, merged and taken back by itself,** and the person wants it so.

Every cut costs an ending with its reviews, a pull request and its merge, a note, and a coordinator
reading its way in. Parts that share files, need each other only as landed code, or are independent stay
in one session. Size is no reason.

Enter each session in the field `sessions` of `plan`: its requirements, what it builds, and what its
boundary buys and costs. Show "one session" beside every cut; the person can say either. For the forecast
give `estimate` the agents you expect in each session.

## A specification

1. What it builds, in one paragraph, and the design parts it realises.
2. The ids of earlier sessions' requirements it builds on.
3. Each requirement it owns, as its whole line. What a later session builds against is one too.
4. Each premise about the platform or the project: its source, whether it was tried, the trial that
   settles it, and what is done if it fails.
5. The order: what must land and be read before the rest, which work goes to which model, and each
   evaluation's pass mark and limit.
6. The person's own steps in it, and when.
7. The forecast.

It names no slices and no files to change: the session decides those.

Name up to five cases the request does not mention and a person who uses the result will meet. Each is a
requirement of its own with the source `derived: <the case>`, and with a test only where C13 of `code.md`
asks for one. Take them up with `from` and give them to the session.
