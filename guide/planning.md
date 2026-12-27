# Planning a work

Read this when a work gets its plan, from which sessions build.

## Who does what

A plan session has no branch and changes nothing in the project. Its documents lie in `design/` and
`specs/` of the work's folder.

- **Each document has one writer,** with the job `build`, who drafts it in its scratch folder. It has not
  read this page: in the field `notes` of `brief` give it what its step reads and makes, and the form
  below in full, as all there is to know: orchestra's program is never read for it, and what `plan` does
  not take goes back to the writer. Judge the draft and put it in place unchanged. What a reader finds
  goes back there too.
- **A study** is a runner's, with the job `research`. **A reader** is a reviewer with the job
  `read-plan`, sent once the draft stands in place.
- `brief` needs an item of the plan: enter one for each document and study, without a requirement, as its
  step begins. A reader goes out from its document's item.

## The twelve steps

Begin a step only once the one before is done and its findings are closed, each with `settle` once its
repair stands in place, since nothing lands here.

1. **The request.** The start has done this: *from* the person's words, now numbered sentences, it *made*
   a reading of each that asks for something, who does what and when; *the person* had one batch of
   questions, on the goal, the limits and how far the work reaches, and the playback, and their yes was
   the *check*.
2. **The inventory.** *From* the sentences, every part of what exists, and the kind of thing it is.
   *Makes* `design/inventory.md`: a row for each aspect to decide, with what "right" means there and who
   decides: the request, research, the person or the design. Add the rows no request names: what the
   platform and its official guidance already provide, tests, how a person recovers, the systems it runs
   on, privacy and security, cost, what it creates and when that goes, documentation, release. *Check:*
   each sentence has a row. A runner who has not seen the inventory lists such a thing's aspects
   from documented practice; what only it names goes in as the gap list. *The person* may look:
   "What would you expect that is not here?"
3. **Research.** *From* the rows marked research. *Makes* a study for each group: facts with sources,
   options with their cost, a recommendation, and what only the person can answer. *Check:* judge each
   report and look up what it rests on.
4. **Directions.** *From* the studies. *Makes* the few choices all else rests on, with their evidence.
   *Check:* a reader says whether each is the person's, has real options and is still open.
   *The person* decides them.
5. **The design.** *From* steps 1 to 4. *Makes*, for each row, the chosen design, what was rejected and
   the evidence; for each choice of step 4 at least two options with their cost, the one that needs
   nothing new first. It starts from the needs, and marks each part of what exists as kept, changed or
   dropped, with the reason. *Check:* each row has its part and each ruling is cited. Then two
   readers at once, one for what is wrong and one for what is missing, and both read the fixes. If findings
   stay open after `reviewFixRounds` rounds, ask the person.
6. **The person's decisions.** *From* the design's open choices. *Makes* rulings, in batches by subject.
   Widen each that shapes the work, from step 1 on, to `work` with `rule`.
   *Check:* a pick goes into the design. An answer that rejects what a part rests on sends that part back
   to step 5, to a new writer who gets the needs and not the old part; only it is read again.
7. **The requirements.** *From* the design. *Makes* `design/requirements.md`, in the form below. *Check:*
   `plan-show` names no sentence and no ruling, each row has a requirement or a reason for none, and each
   proof can fail. Requirements it names as in no session wait for step 9.
8. **The design is final.** *From* steps 5 to 7. *Makes* a design with no open question. *Check:*
   two new readers, as in step 5, read the whole against the request and every ruling. *The
   person* gets the second playback as the reply that ends the turn: what will be built, under their own
   sentences, ending "what is wrong or missing?". Step 9 waits for their yes: record it with `rule`, for
   the session.
9. **The cut.** *From* the requirements and what each needs. *Makes* the sessions, as below. *Check:*
   `plan-show` names no requirement and no session. *The person* sees them at step 12.
10. **The specification.** *From* steps 5, 7 and 9. *Makes* `specs/<session>.md`, as below, for the first
    build session alone; give it its path with `plan`. *Check:* its reader, who reads no repair. A later one is
    written and read as its session begins, since it builds on what then stands.
11. **The plan in plain words.** *From* steps 9 and 10. *Makes* the text of the approval: the cut, the
    forecast, whose times are those of `estimate` and never your own, the cases added since step 8, and the
    person's own steps with their time. *Check:* step 10's reader.
12. **Approval.** First give up this session's items with `plan`, saying where each result stands;
    `plan-show` then ends with 0. *The person* decides once, through the ask tool, on the text of step 11
    and what the first build session would else ask:
    - Where the folder has no Git, call `begin` again, which sets nothing up, and put in its sentence on
      Git, or its way on where Git does not suit the folder or is missing. Say nothing of Git before.
    - Name each command for testing and for preparing a fresh copy that the project's settings lack or
      that has no yes.
    - Say that nothing is built before they open a new conversation and type `/orchestra:start`.

    Where they choose otherwise, go back to the step it changes, with a new item for each document, and
    ask again. After the yes first hand those commands to `config`, in the field `project`, with their yes in
    `words`, also where the folder has no Git. Then enter each step the person has to do themselves with
    `settle`, held by them, and read `ending.md`.

## A requirement

One line for each statement that can fail by itself:

`- <statement> · source: sentence 3, derived: <part> · proof: test: <what shows it> · needs: REQ-4`

- The kinds of proof are `test`, `command`, `driven`, `evaluation`, `reading` and `look`, the last two
  only where no command can decide, and the line says why.
- `needs` stands only where it needs another. One of the same file has no id yet: add it in a later call.

A line that has its id you change with `amend` and never in the file alone, which `plan` passes over; where
its source is the person's words, ask them first. A sentence or ruling that asks for nothing goes into `context`
of `plan`.

## The cut

Work is one session unless a cut buys something:

- **The later part waits on something outside:** the person's decision, a merge, a release, a deploy, or
  a measurement that decides how it is built. The answer is its precondition, which `plan` takes with a
  command that ends with 0 once it is there: for a decision, a search for its question in the work's
  `rulings.jsonl`.
- **Later parts build on this one,** and the cut has it read and used as a whole before they do.
- **A part can be reviewed, merged and taken back by itself,** and the person wants it so.
- **The person said how much fits into one sitting,** such as one evening: cut there, where the first part
  can be used by itself.

Every cut costs an ending with its reviews, a merge, a note and a new coordinator's reading. Parts that
share files, need each other only as landed code, or are independent stay in one session. Size alone is
no reason, but one to ask once, in no playback. Where several areas can each be used alone and the work takes
more than about 100 agents, by the count of `plan` or, before its items stand, by your own for `estimate`, ask:
is the first area to be finished before the next begins, or everything in one go? The second is just as good, and
the quicker way to the whole. Ask nothing where they said that only the finished whole counts.

Enter each session in the field `sessions` of `plan`: its requirements, what it builds, and what its
boundary buys and costs. Show "one session" beside every cut; the person can say either. For the forecast
give `estimate` the agents you expect in each session, a later specification's reader too.

## A specification

1. What it builds, in one paragraph, and the design parts it realises.
2. The ids of earlier sessions' requirements it builds on.
3. Each requirement it owns, as its whole line. What a later session builds against is one too.
4. Each premise about the platform or the project: its source, without the word `source:`, which `plan`
   would take for a requirement's; whether it was tried, the trial that settles it, and what is done if
   it fails.
5. The order: what must land and be read before the rest, which work goes to which model, and each
   evaluation's pass mark and limit.
6. The person's own steps in it, and when.
7. The forecast.

It names no slices and no files to change.

Whoever builds from it reads it and the last note, and looks up in the design, the rulings or `plan.json`
only what it leaves open. So it quotes what the build needs from them, and has none of them read whole.

Name up to five cases the request does not mention and a person who uses the result will meet. Each is a
requirement of its own with the source `derived: <the case>`, and with a test only where C13 of `code.md`
asks for one. Take them up with `from` and give them to the session.
