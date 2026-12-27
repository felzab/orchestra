/** What stands in the order of a reader or of somebody who tries the work out, and what `review` answers with it. */
import { briefTexts } from './brief.ts'

const quoted = (words: string): string => JSON.stringify(words)
const listed = (names: readonly string[]): string => names.join(', ')
const inBackticks = (paths: readonly string[]): string => paths.map((path) => `\`${path}\``).join(', ')

/** What a reader is asked beside its checklists, one place for the orders and for the message that has a fix read. */
export const questionTexts = {
  statements: '"Does the change do each statement?"',
  /** The words on a missing test found one that holds nothing in each of six readings, as in `mod/text/simple.ts`. Without an end readers broke a hundred lines, and a few showed the same. */
  evidence:
    '"Would the named evidence fail without the change? If it also lost or changed what nobody asked it to touch, which test ' +
    'would fail?" Break for this up to three different things in the program or its data, those whose loss would hurt most, or ' +
    'without a shell judge the same three by reading. Name a missing test only where otherwise nobody would see the harm, all of them in one finding.',
  spareTest:
    '"Which test here holds nothing of its own, because another test, the types or the tool itself holds it already?" ' +
    'File one finding of the class `minor` for each such test, and name in it what holds the same thing.',
  shown:
    '"Read each sentence the change shows a person, as somebody who writes no code, or gives a model: is it true in every ' +
    'state that shows it, and do they learn what happened and what they can do?"',
  misuse:
    '"Use it wrongly: what stands if it is left half-way and taken up again, if it is called or pressed twice or from two ' +
    'places at once, if something it reads is missing, half written or from an earlier version, if what it depends on is ' +
    'slow or fails, or on another system than this one, or if what it reads was sorted, renamed or saved anew by another ' +
    'program?"',
  ways:
    '"Which things does somebody do with the result that run through two or more parts? Follow each from its first step to ' +
    'its last, also stopped half-way and taken up again, and begun in another state than the usual one."',
  intent:
    '"What is missing of what was asked? What is there that nobody asked for? What differs from the plan with no amendment ' +
    'that records it?"',
  unmentioned: 'What the request does not mention, judge by what a reasonable person using it expects.',
} as const

const cutInto = 'The work was cut into'
const yours = 'Yours is piece '

const report = 'Report each fault with the exact steps that show it, what happens and what should happen.'

/** What each reader of a large work is asked, alone and in place of a checklist. The first two are the words that were measured. */
export const pieceTexts = {
  piece: ({ number, count }: { readonly number: number; readonly count: number }): string =>
    `${cutInto} ${String(count)} pieces for checking, by what belongs together. ${yours}${String(number)}: the files ` +
    `listed under "${briefTexts.readPaths}". Read whatever else you need to judge them. Others check the other pieces, and one the ` +
    `places where they meet. Please check all of yours, whatever the kind of fault. ${report}`,
  joints: (count: number, areRead: boolean): string =>
    `${cutInto} ${String(count)} pieces for checking, by what belongs together, listed under "${meetingTexts.heading}" with ` +
    `their files. Others check each piece by itself${areRead ? ' or have done so' : ''}. Yours is where the pieces meet: what one hands ` +
    'to another, what two of them say or decide about the same thing, and what a person goes through from the first step to the ' +
    `last. Please check all of these places, also those the list does not name. ${report}`,
  record:
    'Follow each record that the work keeps, such as a file, a table or a setting, from where it is written to each place that ' +
    'reads it, also in a file that this work did not change, and begin with the one that most items write or read. Do two parts disagree on what stands in it, and what does a ' +
    `crash or a second run leave there? ${report}`,
  path:
    'Follow one thing somebody does with the result from its first step to its last: the flow named above, or where none is ' +
    'named the one that runs through most of the items. What happens at each step, also where it is stopped half-way and taken up ' +
    `again, and where it begins in another state than the usual one? ${report}`,
  request:
    'Follow each thing the person asked for or decided, in their own words, to where the result does it. What was lost or changed ' +
    'on the way, and what is there that nobody asked for?',
}

/** Whether this order asks what a reader of a large work is asked, whatever the size of the work is by now. */
export const isOfLarge = (order: string): boolean =>
  [cutInto, pieceTexts.record, pieceTexts.path, pieceTexts.request].some((one) => order.includes(`## ${readerTexts.questions}\n\n${one}`))

/** Whether it is that of whoever reads one piece of it, and none that follows something through all of them. */
export const isOfPiece = (order: string): boolean => isOfLarge(order) && order.includes(yours)

/** Where the pieces of a large work meet, for the one who reads just that. */
export const meetingTexts = {
  heading: 'Where the pieces meet',
  pieces: 'The pieces, each with its items and its files:',
  piece: (number: number, items: readonly string[], paths: readonly string[]): string =>
    `piece ${String(number)}: ${items.length === 0 ? 'no item' : listed(items)}${paths.length === 0 ? '' : ` · files: ${inBackticks(paths)}`}`,
  joints: 'The places where two of them meet, as far as the plan and Git show one:',
  noJoint: 'The plan and Git show no place where two of them meet: no file, no flow and no item that waits for another.',
  /** `items` is each item on it with its piece. */
  file: (path: string, items: readonly string[]): string => `the file \`${path}\`, changed by ${listed(items)}`,
  flow: (flow: string, items: readonly string[]): string => `the flow ${flow}, on which lie ${listed(items)}`,
  wait: (item: string, items: readonly string[]): string => `${item} waited for ${listed(items)}`,
  placed: (item: string, piece: number): string => `${item} (piece ${String(piece)})`,
}

/** The blocks of an order. A text of somebody's comes as one line in quotes, or stands in a fence behind its heading. */
export const readerTexts = {
  before: 'What lies before you',
  tree: (path: string): string => `The project as it stands at the commit you read: \`${path}\``,
  ownTree: 'Your own tree stands at the commit you read.',
  /** Behind it. Without this several readers ran the same checks on the same commit, and slowed each other until sound tests failed. */
  gatePassed: "The project's gate has passed on it: run neither the gate nor the whole test suite again.",
  copies: (path: string): string => `The result, which is in no Git commit, as copies of its files: \`${path}\``,
  authors: (path: string): string => `What its authors say of it, commit by commit: \`${path}\``,
  /** For whoever tries the work out. */
  unopened:
    'Open no source code of the change before you have used the result: a newcomer has none. What ships, such as a readme, is ' +
    'yours to read.',
  change: (path: string): string => `What was changed, as one file: \`${path}\``,
  pages: (paths: readonly string[]): string =>
    `Hold the change against ${inBackticks(paths)} as a checklist too: a departure from it is a finding.`,
  projectRules: (path: string): string =>
    `The project's own rules for a review: \`${path}\`. What the change breaks of them is a finding that quotes the rule.`,
  flows: (flows: readonly string[]): string =>
    `Flows, each one thing somebody does with the result from the first step to the last outcome: ${listed(flows)}`,
  items: (items: readonly string[]): string =>
    items.length === 1 ? `Item of the plan: ${items.join('')}` : `Items of the plan:${items.map((item) => `\n  - ${item}`).join('')}`,
  /** `named` is its id with its title. */
  item: (named: string, flows: readonly string[], paths: readonly string[]): string =>
    [
      named,
      ...(flows.length === 0 ? [] : [`flows: ${listed(flows)}`]),
      ...(paths.length === 0 ? [] : [`files: ${inBackticks(paths)}`]),
    ].join(' · '),
  files: (paths: readonly string[]): string => `Files that are yours too, though a commit outside every item changed them: ${inBackticks(paths)}`,
  /** The same in a review, whose commits are all of one kind. */
  beside: (paths: readonly string[]): string => `Files that are yours too, since nobody has read what changed in them: ${inBackticks(paths)}`,
  /** The checklists for what no reader of an item saw. */
  forFiles: (checklists: readonly string[]): string =>
    `Work ${inBackticks(checklists)} on these files alone, since the readers of the items held the rest against it.`,
  readings: (pages: readonly string[]): string =>
    `These readers went through their items line by line before, and nobody asks you to do that again. Their reports: ${inBackticks(pages)}`,

  /** For whoever has no shell: the files only a program opens, each with the reports of those who had one. */
  opened: (files: readonly { readonly path: string; readonly pages: readonly string[] }[]): string =>
    [
      'You have no program for the files below, and `Read` opens at most a short PDF. For these alone the reports beside one count as your own reading of ' +
        'it: judge by them what you are asked of that file, and name the report in your evidence. What no report says of it ' +
        'name in `unread`: the id of its item alone as `what`, and the file as `left`.',
      ...files.map(({ path, pages }) => `  - \`${path}\`: ${pages.length === 0 ? 'nobody who can open it has reported on it yet' : inBackticks(pages)}`),
    ].join('\n'),
  unreadItems: (items: readonly string[]): string =>
    `Nobody has read these items by themselves, so read them line by line: ${listed(items)}`,

  writer: 'What its writer says of it',
  riskiest: (words: string): string => `The line it trusts least: ${words}`,
  notTested: (words: string): string => `Not tested: ${words}`,

  questions: 'What you are asked',
  /** Before all else, for the one agent that looks at a work. */
  wholeFirst:
    'Look over all of this work as somebody who has to rely on it, and find what is wrong with it, also what no list and no question of this order names. ' +
    'Only then work through those.',
  /** For one who reads and uses it. It stands in the order as it is here, so that a later message to its reader can tell by it. */
  useFirst: 'You alone look at this work, so use it too, and first: before you open its source or the difference.',
  /** Behind it. `page` is that of the job of whoever uses a result and nothing else. */
  useAs: (page: string): string =>
    `How, \`${page}\` says. Once you have used it, read it as your own page says. What you met in use is a finding like any ` +
    'other, and `done` names each run.',
  forEach: 'For each requirement under "Requirements":',
  besides: 'Of the change as a whole:',

  intent: 'What was asked, planned and decided',
  goals: (path: string): string => `The goals: \`${path}\``,
  byHand: (path: string): string => `What was done by hand, without the program: \`${path}\``,
  request: 'The request, in the words of the person:',
  table: (plan: string): string =>
    `The requirements, as they stand. "You" in these lines is the person, and a long statement is cut: it stands whole in \`${plan}\`.`,
  /** The same where the order asks for the rest of them, each in a line of its own. */
  otherTable: (plan: string): string =>
    `The requirements this order does not ask you for, as they stand. "You" in these lines is the person, and a long statement is cut: it stands whole in \`${plan}\`.`,
  /** Behind the short lines of those that a reader of a large work holds. */
  shortLines: (plan: string): string =>
    `"You" in these lines is the person, and a long statement is cut: each stands whole, with its source and its proof, in \`${plan}\`.`,
  amendments: 'The amendments of this session:',
  amendment: (id: string, changes: string, reason: string): string => `${id} · ${changes} · reason: ${reason}`,
  /** `built` is `null` where it was given up, and `planned` where it is new. */
  amended: (id: string, planned: string | null, built: string | null): string =>
    `${id} from ${planned ?? 'nothing'} to ${built ?? 'nothing'}`,
  noAmendment: 'No amendment was made in this session.',
  rulings: 'What the person decided:',
  ruling: (number: number, question: string | null, answer: string, note: string | null): string =>
    `ruling ${String(number)} · ${question === null ? '' : `asked: ${question} · `}answer: ${answer}${note === null ? '' : ` · note: ${note}`}`,

  published: 'What gets published',
  words: 'All that a person reads in the change is yours, also what stands in code. Hold it against every item of the checklist `words`.',
  messages: (file: string, list: string): string =>
    `Read each commit message in \`${file}\`, and hold them against the items of \`${list}\` under "What is published": a ` +
    "private person, machine or project, somebody's words quoted without their leave, a private record, and a password.",
  disclosure: "Look in the lines you read for all that is secret or private to somebody too.",

  /** Notes of an order, which stand indented. */
  left: (all: readonly { readonly what: string; readonly left: string }[]): string =>
    [
      'An earlier reader did not read the following, and it alone is yours. Beside each stands what is left of it.',
      ...all.map(({ what, left }) => `${what}: ${left}`),
    ].join('\n'),
  studies: (pages: readonly string[]): string => `What studies of this work found, on which it was built: ${listed(pages)}.`,
  results: ({ results, lost, left }: Readonly<Record<'results' | 'lost' | 'left', readonly string[]>>): string =>
    [
      `The result was taken from what the accepted reports and the plan name. Copied for you: ${listed(results)}.`,
      ...(left.length === 0
        ? []
        : [`Named there and not copied, since Git held them before this session began or they may be private: ${listed(left)}.`]),
      ...(lost.length === 0 ? [] : [`Named there, but no file bears the name: ${listed(lost)}.`]),
    ].join('\n'),
}

/** The page with what was found and decided so far, for one reader. */
export const soFarTexts = {
  /** Where the order and the page of a fix name it. */
  named: (path: string): string =>
    `What was found and decided so far, in short: \`${path}\`. Open it once your own findings stand, so that you file nothing twice.`,
  heading: '# What was found and decided so far',
  cut: (isMendedOut: boolean): string =>
    `One line each. A long text is cut and ends with "…".${isMendedOut ? ' What an earlier repair mended is left out.' : ''}`,
  findings: '## Findings',
  finding: (id: string, weight: string | null, text: string, state: string): string =>
    `${id}${weight === null ? '' : `, ${weight}`}: ${text} · ${state}`,
  open: (item: string | null): string => (item === null ? 'open' : `open, to be mended with ${item}`),
  /** Of one that the very part was given which its reader reads for the first time. */
  openHere: (id: string): string =>
    `open, and the part you read is to mend it: look whether it does, and where it still stands, file it as a finding that names ${id}`,
  withPerson: 'open, and the person decides on it',
  letStand: (ruling: number | undefined): string => `left as it is, as the person decided in ruling ${String(ruling)}`,
  outside: 'left as it is, since it lies outside the request',
  /** For whoever is asked just that, who must not read an answer here. */
  asked: 'your message asks you whether it is mended',
  /** For another one that a commit of that fix closed, which may be the same matter in other words. */
  byThisFix: 'the fix you read is to mend it too',
  closed: (how: string, evidence: string): string => `closed, ${how}: ${evidence}`,
  rulings: '## What the person decided',
}

const again = 'Then make the same call again.'
const exitCode = (code: number | null): string => (code === null ? 'was ended before it gave an exit code' : `ended with exit code ${String(code)}`)

/** What the coordinator reads. */
export const reviewAnswers = {
  noSession: 'No session of a work is open in this conversation, so there is nothing to give to readers.',

  // Nobody is ordered, and that is right
  atQuick:
    'At the level "quick" nobody is sent out to read, so no order was written. Read the change yourself. Where the project ' +
    'has a remote, look through it and its commit messages before a push, for all that is ' +
    'secret or private to somebody.',
  ofPlan: 'A plan has readers of its own, which `guide/planning.md` names, so no order was written.',
  noExercise:
    'At the level "simple" somebody tries out what was built only where it has several parts, all of them together and ' +
    'without "item". So no order was written.',
  oneRead:
    'The work has one item, whose readers saw all of it, and no commit outside it changed a file. So no order was written, ' +
    'and nobody has to read it once more.',
  oneUnread: (id: string, isReview: boolean): string =>
    isReview
      ? `The change was given out as the one part ${id}, and no report of a reader of it is accepted yet. No order was written. ` +
        'Send its reader out, or wait for its report and judge it, and make the same call then. Where its stage was closed, call the stage "slice" ' +
        'again with the same range.'
      : `The work has the one item ${id}, and no report of a reader of it is accepted yet. No order was written. Where nobody ` +
        `reads it now, call the stage "slice" with "item" as "${id}".`,
  oneUsed: (id: string): string =>
    `The work has the one item ${id}, and both its readers at the stage \`slice\` use it too, so nobody else tries it out. No order was written.`,
  nothingLanded: 'No item has landed in this session, so there is nothing to read together. No order was written.',
  nobody: 'No checklist holds for what was changed, so nobody would have anything to look for. No order was written.',

  // Why a call is refused
  itemInReview: 'Nothing is built in a review, so no item of the plan can be read. Give "span" with the range in place of "item".',
  spanMissing: 'A review of a change that exists needs "span" at every stage, with its Git range in "range".',
  spanElsewhere:
    'Only a review of a change that exists is read by "span". This work builds something, so name an item for the stage ' +
    '"slice", and nothing for "whole".',
  isStage: (id: string): string => `${id} stands for a stage of the review and is no work anybody could read. Name an item that was built.`,
  inNoCommit: (id: string): string =>
    `What ${id} gives is in no Git commit, so it is not read by itself. Once its report is judged, call the stage "whole".`,
  noFlow: (id: string, flow: string, flows: readonly string[]): string =>
    `The plan has ${id} on no flow ${quoted(flow)}` + (flows.length === 0 ? ', nor on any other.' : `. It has these: ${flows.map(quoted).join(', ')}.`),
  notTriedOut: (id: string): string =>
    `Nobody has tried out all of ${id} yet, so one flow of it would leave the others to nobody. Make this call without "flow".`,
  stillWrites: (name: string): string => `${name} still works on it. Make the same call once it has reported and you have judged that.`,
  harmMissing:
    'This work has one part, so one agent checks all of it, and a second one tries to make one harm happen. Name in "harm" the ' +
    'one that would hurt somebody most, such as "a wrong sum that nobody notices", and make the same call again. No order was written.',
  notReported: (name: string): string =>
    `The last round of ${name} has no report, so nothing says that its work is finished. Have it report, or where nobody needs ` +
    `its work any more, give that up with \`discard\`. ${again}`,
  uncommitted: (name: string): string =>
    `${name} left changes in no Git commit, which no reader would see as they land. Have it commit them, or where nobody needs ` +
    `its work any more, give that up with \`discard\`. ${again}`,
  nothingOf: (id: string): string =>
    `Nothing of ${id} waits for a reader: each change of it that \`land\` recorded has been read, at this stage or another, and ` +
    `no agent has work on it that nobody read. Where \`end\` named this call, call \`end\` again. Where you changed it yourself, ` +
    `record that with \`land\`. ${again}`,
  nothingJudged: 'No accepted report says what the result of this work is. Judge the reports first. Then make the same call again.',
  noPlan:
    'This work has no plan, so it has no stage of the review: one agent checks all of it, or two at `thorough`. Call `end`, ' +
    'which gives the call that sends it out.',
  nothingNamed:
    'No agent reported on this work, and the plan names no file that holds its result. Where you made the result yourself, ' +
    'write it into a file and name that with `plan` under "paths" of its item. Then make the same call again.',
  noRange: (range: string): string =>
    `Git finds no commits by the range ${quoted(range)}. Give it as two names with two dots between them, such as main..feature.`,
  noStart: (range: string): string =>
    `Git finds no commit from which both ends of the range ${quoted(range)} come. The very first commit of a project cannot be ` +
    'read as a change either, since nothing stands before it.',
  sharedFile: (id: string, paths: readonly string[]): string =>
    `The part ${id} holds these files already, and others beside them: ${listed(paths)}. A file that several parts share goes ` +
    `into one of them. Leave it out here, name all files of ${id} here too so that this part takes its place, or give ${id} up ` +
    'with `plan` first. No order was written.',
  movedOn: (id: string, paths: readonly string[]): string =>
    `The part ${id} was read at another commit, and these of its files have changed since: ${listed(paths)}. Call the stage ` +
    '"slice" for that part again, and this one once it is read. No order was written.',
  /** Why a part of a review stands in the plan no more. */
  partOf: (id: string): string => `Its files are read with those of ${id}.`,
  /** Beside what landed behind a stage's commit. */
  newer: (range: string): string => `the newer commits of ${quoted(range)}`,
  readBefore: (readers: readonly string[]): string =>
    `This was read at the same commit already, by ${listed(readers)}, so no order was written. Judge each report that is not ` +
    'judged yet.',
  emptyRange: (range: string): string => `The range ${quoted(range)} changes no file, so there is nothing to read.`,
  notInRange: (paths: readonly string[], range: string): string =>
    `The range ${quoted(range)} does not change ${paths.map(quoted).join(', ')}. Name files it changes, each from the project's folder.`,
  noParts:
    'No part of this range has been given to a reader. A change that its author rewrote counts as a new one. Call the stage ' +
    '"slice" first, once for each part of the range.',
  stillOut: (stage: string, isOneEnough: boolean): string =>
    `The stage ${stage} is not read to its end, so nothing was changed. See below whom it waits for, and make the same call ` +
    `once ${isOneEnough ? 'one' : 'each'} of them has reported.`,
  /** Whom a stage waits for, each group only where there is somebody in it. */
  awaited: (
    stage: string,
    { unsent, held, atWork, silent }: Readonly<Record<'unsent' | 'held' | 'atWork' | 'silent', readonly string[]>>,
  ): string =>
    [
      `The stage ${stage} waits for these:`,
      ...(unsent.length === 0 ? [] : [`- Not sent out yet, though the order stands: ${listed(unsent)}.`]),
      ...(held.length === 0 ? [] : [`- Held back, and named to you once they may start: ${listed(held)}.`]),
      ...(atWork.length === 0 ? [] : [`- At work: ${listed(atWork)}.`]),
      ...(silent.length === 0
        ? []
        : [
            `- Ended without a report: ${listed(silent)}. Have it go on by a message, or order who takes its work up by \`brief\` ` +
              'with "after".',
          ]),
    ].join('\n'),
  unneeded: (stage: string): string =>
    `Nobody has gone out for the stage ${stage} yet. Where nobody is to read there any more, close it with "end", which ` +
    'takes its orders back.',
  /** Behind the commit that a stage reads, which stays from the moment somebody reads there. */
  later: (stage: string, items: readonly string[]): string =>
    `These came after the commit that the stage ${stage} reads, so none of its orders holds them: ${listed(items)}. Once its ` +
    'readers have reported and been judged, close it with "end" and make this call again, which reads all of it as it stands then.',
  nothingLeft: (stage: string): string =>
    `No report of the stage ${stage} names anything as unread that nobody was given yet, so no order was written. Once each ` +
    'report is judged, close the stage with "end".',
  leftToNobody: (stage: string): string =>
    `The reader of the stage ${stage} has reported. At the level "simple" nobody else is sent out for what it left, so no ` +
    'order was written. Close the stage with "end". Where that report was sent back, make this call again behind that, which ' +
    'has the whole read anew.',

  // Why nobody may read yet, which `override` passes
  noChecks: (name: string): string =>
    `The report of ${name} does not say how its checks ended, and nobody reads work before they pass. Send it back for that.`,
  checkFailed: (name: string, check: string, code: number): string =>
    `The check ${quoted(check)} ${exitCode(code)} in the report of ${name}, and nobody reads work before its checks pass. Send it back.`,
  gateFailed: (command: string, code: number | null, commit: string): string =>
    `The project's gate ${quoted(command)} ${exitCode(code)} on the Git commit ${commit}, and nobody reads a state it does not ` +
    `pass on. Repair what it found, and call \`gate\`. ${again}`,
  gateDue: (commands: readonly string[], commit: string): string =>
    `The project's gate has not run on the Git commit ${commit}: ${commands.map(quoted).join(', ')}. Nobody reads a state it has ` +
    `not passed on. Call \`gate\`. ${again}`,
  gateUnsure: (told: readonly string[]): string =>
    `Whether the project's gate has passed cannot be told, so nobody was given anything to read. ${told.join(' ')}`,

  /** `landed` is the commit of the coordinator's own change, and `count` how often it was used since: never, or once. */
  /** `isLook` where it is a letter or slides, which nobody uses and somebody has to look at. */
  unused: (id: string, landed: string, count: number, isLook = false): string =>
    isLook
      ? `${id} is your own change, and no look at it is recorded since it landed as ${landed}. Before somebody else reads it, open ` +
        'it with its program and look at each page as whoever gets it sees it. Record that with `prove` as a proof of the kind ' +
        `"driven". ${again} Where no program here opens it, say so to the person.`
      : `${id} is your own change, and ${count === 0 ? 'no use of it is' : 'only one use of it is'} recorded since it landed as ` +
    `${landed}. Before somebody else reads it, use it once as a person would and once wrongly, and see what each gives. ` +
    `Record each with \`prove\` as a proof of the kind "driven", the wrong one with what it answered. ${again}`,

  // The orders
  written: (stage: string, count: number): string =>
    `The stage ${stage} has ${count === 1 ? 'one order' : `${String(count)} orders`}. Nobody was sent out: make each call of ` +
    'Agent below as it stands.',
  takenBack: 'The orders written for it before are gone, since nobody had gone out with them.',
  ahead: (ids: readonly string[]): string => `Not landed yet, and so in none of these orders: ${listed(ids)}.`,
  /** Of a large work, whose readers get none of these files. */
  brought: ({ count, branch }: { readonly count: number; readonly branch: string }): string =>
    `${count === 1 ? 'One changed file' : `${String(count)} changed files`} came with a merge of the branch ${quoted(branch)} and stand as they do ` +
    'there. They are no change of this work, so they count for nothing in its size, and none of these orders names them.',
  /** `openers` are those of these orders who can open the files. */
  unopened: (files: readonly string[], blind: readonly string[], openers: readonly string[]): string =>
    `Only a program opens ${inBackticks(files)}, and nobody who has one has reported on that yet. So ${listed(blind)} cannot judge ` +
    'what is asked of it and leaves it unread. ' +
    (openers.length === 0
      ? 'Open it yourself with a program, and judge what the report leaves open about it.'
      : `Make this call again once ${listed(openers)} has reported and is judged, and not before: one more reader then gets that report.`),
  reader: (
    { name, type, job }: { readonly name: string; readonly type: string; readonly job: string },
    given: Readonly<Record<'checklists' | 'items' | 'flows' | 'files', readonly string[]>>,
    part: string | null = null,
  ): string =>
    [
      `${name}: ${type}, on the job ${job}`,
      ...(part === null ? [] : [`reads: ${part}`]),
      `checklists: ${given.checklists.length === 0 ? 'none' : listed(given.checklists)}`,
      ...(given.items.length === 0 ? [] : [`items: ${listed(given.items)}`]),
      ...(given.flows.length === 0 ? [] : [`flows: ${given.flows.map(quoted).join(', ')}`]),
      ...(given.files.length === 0 ? [] : [`further files: ${listed(given.files)}`]),
    ].join('\n- '),
}

/** What each reader of a large work reads, and of a work of one part, for the coordinator. */
export const partTexts = {
  all: 'all of it',
  harm: (harm: string): string => `for one harm alone: ${harm}`,
  piece: ({ number, count }: { readonly number: number; readonly count: number }): string => `piece ${String(number)} of ${String(count)}`,
  joints: 'where the pieces meet',
  record: 'each record, from where it is written to where it is read',
  path: 'one path, from its first step to its last',
  request: 'what the person asked for, in their words',
}

/** Each step, as the log and the stored report of a fault name it. */
export const orderSteps = {
  look: 'see what is to be read',
  gate: 'see whether the checks have passed',
  choose: 'choose who reads what',
  noteItem: 'note the stage in the plan',
  clear: 'take back orders nobody went out with',
  writeOrder: 'write the orders',
  noteStage: 'note the stage in the record of the session',
  freeze: 'make what the readers read',
}
