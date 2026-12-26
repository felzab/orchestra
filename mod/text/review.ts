/** What the coordinator reads of `review`: what the operation is for, what each field takes, and why a call is refused. */
export const reviewTexts = {
  summary:
    'Writes one order for each agent that reads or tries out the work at a stage of its review, and gives the call that ' +
    'starts each. It sends nobody out itself',

  // The fields
  stage: [
    'Which reading is due. A call gives for each agent its name, type, job, checklists, flows and items, the path of its ' +
      'order, and the call of `Agent` that starts it, which you make as it stands. Order no reader with `brief`, but for ' +
      'one that takes up the work of a reader who cannot go on.',
    'slice: one item by itself, with `item`. Call it for an agent\'s item once its report is judged and before `land`, ' +
      'and for a change of your own once `land` has recorded it. It gives one reader, or two, neither ' +
      'told of the other, where the item has the tier `high` or writes where the project says its data lies, or where its change holds more than 1,000 changed lines.',
    'whole: how all of it fits together, with no other field. Call it once a session, when the last item has landed and ' +
      '`gate` has passed. It gives none for one item beside which nothing changed, ' +
      'and else one Intent reader for each flow that runs through two or more items and one for all other items and files, one Words reader for all that a person reads and the commit messages, one ' +
      'Code reader where more than texts was made, and one Proof reader where that is more than files of an office program too. Called again before anybody has gone out, it writes the orders anew, such as once `plan` has put the ' +
      'name of a flow right. Called again once a report names something as unread, it gives one more ' +
      'reader for just that. At `thorough` it cuts a work of several items from 6,500 changed lines on into pieces by what belongs together, and gives in place of all these ' +
      'one reader for each piece, one for the places where they meet, and three who follow the records, one path and the words of the person through all of it.',
    'exercise: an agent uses what was built as a newcomer would. Without `item` call it beside `whole`: it ' +
      'gives one agent for each flow that runs through two or more items and one for the rest. With `item` it gives one agent for that item: before `land` where its tier is `high` or it writes where the data lies, and after a fix ' +
      'for the repaired item where another agent had tried it out.',
    'final: the end of a work of several sessions. With no other field. Call it when the last session has nothing left to build and the earlier proofs have ' +
      'run once more. It gives two readers: one holds the request and every ruling, and one looks for what nobody asked for.',
    'At `thorough` a work of one item has two agents in all, both from `slice`: one checks all of it, and one tries to make ' +
      'the harm happen that you name in `harm`. `whole` and `exercise` give none.',
    'A review of a change that exists has no item to name: call `slice` with `span` once for each part you cut the range ' +
      'into, then `whole` and `exercise`, each with the same `range`. `whole` and `exercise` go out once the reports of the parts are ' +
      'judged, and not beside them. The orders of the parts name no requirement: give each part its own with `plan` before you call ' +
      '`whole`, whose Intent reader answers them. From 6,500 changed lines on the parts are the pieces, and nobody ' +
      'goes out for one again: the files that no part holds are cut into further pieces, each with a reader.',
    'Where the result is in no Git commit, as with research or an answer, call no `slice`. Once the reports are judged, ' +
      '`whole` gives one Intent, one Words and one Proof reader, with one Code reader where the result holds code. They read a copy of the reports and of the files these name as the result.',
    'Every other reader reads a state that no later commit changes: a copy of the project at one commit, the change as ' +
      'one file and the commit messages, or for an item that has not landed its writer\'s own tree. A call is refused, ' +
      'and writes nothing, while the project\'s `gate` has not passed on the commit to be read, or for an item that has ' +
      'not landed, while a check in its writer\'s report did not end with 0.',
  ].join('\n'),
  item:
    'The item of the plan, such as S7: for `slice`, and for `exercise` of one item by itself. Beside `fix` or `end` it is ' +
    'the item whose stage is meant.',
  span: 'Only in a review of a change that exists: what is read, since nobody built it here.',
  range:
    'The commits of the change, as Git takes a range, such as main..feature. Give the same one at each stage. Name the branch ' +
    'that holds the change, and fetch one you have no branch of into a new one first. Where its author changed it since, ' +
    'bring that branch and, with `git fetch`, the one of the remote up to date first. One that they amended or rebased ' +
    'counts as a new change, and its parts are read anew.',
  paths:
    'For `slice` alone: the files of this part, each from the project\'s folder. Cut a range by its files into parts, ' +
    'each the files of one thing that works alone, whatever its number of lines. A file that several of them share goes ' +
    'into one part. Left out, the whole range is one part: right where one reader can hold it, about 200 changed lines, ' +
    'and a mistake in it does no lasting harm.',
  face: 'For `slice` alone: true where a person sees what this part changes, as in `plan`, so that its look is judged.',
  flows: 'For `slice` alone: the flows that run through this part, each named as in `plan` and alike in every part.',
  harm:
    'For `slice` of the one item, or the one part of a range, at `thorough`, which needs it: the one harm that would hurt somebody most, on one ' +
    'line, such as "a wrong sum that nobody notices". The second agent tries to make it happen.',
  flow:
    'For `exercise` with `item` alone, after a repair: the one flow of the item that the repair touched, by its name in the ' +
    'plan. Without it each flow of the item is tried out again.',
  fix:
    'Has a repair read by those who found the faults: the name of the agent that made it, before it lands, or the Git commit ' +
    'of a repair of your own, once `land` has recorded it. It goes beside a `stage` whose readers found one. It gives the ' +
    'message to send with `SendMessage`, or for a repair of code whose reader would cost more to wake than a new agent, the ' +
    'call of `Agent` for that one, and starts nobody. Of those who found only small things one who ran the program reads ' +
    'and one who only read, and each answers for the others of its kind too. Whoever found something ' +
    'important always reads. Where one of them read at another stage, the answer names that call. The reader then says of ' +
    'each finding whether it is closed. At `slice` it also gives the message for whoever read the item, where that was given a ' +
    'requirement since.',
  end:
    'Closes each open stage of this kind, or the one of `item`, and removes the copy of the project its readers read. ' +
    'Call it once every report of the stage is judged: before that the stage stays open, and the answer names who is ' +
    'missing. It stays open too while something a reader named as unread was given to ' +
    'nobody. A stage that nobody has gone out for closes at once, and its orders are taken back. A session does not end ' +
    'while a stage is open.',

  // A call that is refused, each a clause in lower case without a full stop
  itemMissing: '"item" or "span" is missing, one of which the stage "slice" needs',
  flowAlone: '"flow" stands only at the stage "exercise" beside "item", without "fix" and "end"',
  harmAlone: '"harm" stands only at the stage "slice" beside "item" or "span", without "fix" and "end"',
  foreign: (field: string, stage: string): string => `"${field}" is no field of the stage "${stage}"`,
  notBeside: (field: string, beside: string): string => `"${field}" and "${beside}" exclude each other`,

  /** How its work is done without the program. The line for byhand.md comes behind it. */
  byHand: [
    'Where the project has a gate, run it on the commit to be read, and order nobody while it does not end with 0. For an item that has not landed, read `checks` in its writer\'s report in place of it.',
    'Make what is read in review/<stage>-<number>/ of the session\'s folder in the cache: with git worktree add --detach tree <commit>, git diff <where the change begins> <commit> written into change.diff, and git log of the same range into messages.txt. An item that has not landed is read in its writer\'s tree, with git diff <the session\'s branch>...<the writer\'s branch> as change.diff. Where the result is in no commit, copy the files the judged reports name into tree/.',
    'Add to the session in work.json, under stages, the stage with its number, item, commit, base, tree and the names of its readers.',
    'Write the order of each reader as the prompt of an Agent call, in the form the orders in briefs/ have: Stage and Reads in its header, the requirement lines of its items from plan.json, those paths, the files of checklists/ that fit what it reads, and what it is asked. Send out one reader for an item; for the whole at simple one and beside it one who uses the result, and at thorough one for each flow through several items, one for the rest, and one each for code, words and proof. From 6,500 changed lines on cut a work of several items into pieces of 3,400 to 6,500 lines, and send out at thorough one for each piece, one for the places where they meet, and one each for the records, one path and the words of the person.',
    'Judge each report. Then remove the copy with git worktree remove, and give the stage its endedAt in work.json.',
  ],
}
