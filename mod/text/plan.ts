// What the coordinator or the person reads where `plan` is called.
import { type Amendment, proofKinds, type ProofKind } from '../core/records.ts'

/** A text of the caller's, on one line in quotes, so that a line break in it cannot word a line of orchestra's own. */
const quoted = (words: string): string => JSON.stringify(words)
const listed = (names: readonly (string | number)[]): string => names.join(', ')

/** As many faults as one answer names, since a file in another form has one on each line. */
const shownFaults = 10

/** `field` stands in quotes in each, as `"items[0].after"`, or is what `inLine` gives. Most are clauses without a full stop. */
export const planTexts = {
  // A call whose fields do not fit together, each a clause in lower case, as a schema's misfit is
  partOfRequirement: (field: string): string =>
    `"${field}" is missing: a requirement is given whole, with its statement, source, proof and kind, or by its id alone`,
  partOfItem: (field: string): string =>
    `"${field}" is missing: a new item has a title, paths, requirements and premises, and one of the plan is changed by its id`,
  needsAlone: (field: string): string =>
    `"${field}" names a requirement of the plan, of which only "needs" is set here, so give the two alone: \`amend\` changes ` +
    'its statement and its proof, and a new requirement gets its id from the program',

  stageOfReview: (field: string, stage: string): string =>
    `"${field}" is "${stage}", and \`review\` adds the item of such a stage itself: here it is "final" alone`,
  stageAlone: (field: string): string =>
    `"${field}" makes an item no work, so it is given with a new item alone that has no path and no requirement`,
  flowTwice: (field: string): string => `"${field}" names a flow that stands in the list already`,

  // A call that is refused
  refused: (faults: readonly string[]): string => {
    const left = faults.length - shownFaults
    return [
      `Nothing was changed: ${faults.slice(0, shownFaults).join(';\n')}`,
      ...(left > 0 ? [`and ${String(left)} more of this sort`] : []),
    ].join(';\n')
  },
  /** A part of a line of the file `from`, as a fault names it. */
  inLine: (part: string, line: number): string => `the ${part} in line ${String(line)} of the file`,
  /** Such a line itself. */
  line: (line: number): string => `line ${String(line)}`,
  lacks: (field: string): string => `${field} is missing`,
  lacksSource: (field: string): string => `${field} is missing: ${sourceForms}`,
  sourceForm: (field: string, source: string): string => `${field} is ${quoted(source)}: ${sourceForms}`,
  lacksKind: (field: string): string => `${field} is missing: a proof is of one of the kinds ${listed(proofKinds)}`,
  noReason: (field: string, kind: ProofKind): string =>
    `${field} is of the kind "${kind}", which only counts where no command can decide, and has to say why, as in ` +
    '"no command can decide whether the tone is right"',
  noNumber: (field: string, kind: 'sentences' | 'rulings', number: number): string =>
    kind === 'sentences'
      ? `${field} names sentence ${String(number)}, which the request does not have`
      : `${field} names ruling ${String(number)}, which is not recorded`,
  /** `why` is a sentence or a clause on the file that holds the numbers. */
  notChecked: (field: string, why: string): string => `${field} names a number that cannot be checked: ${why}`,
  noRequest: (path: string): string => `${path} is missing`,
  notInPlan: (field: string, id: string): string =>
    `${field} names ${quoted(id)}, which the plan did not hold before this call`,
  unknownRequirement: (field: string, id: string): string =>
    `"${field}" names ${id} by its id alone, and the plan does not hold it: give it whole, with its statement, source, ` +
    'proof and kind',
  /** `earlier` is the field of the same call that gave the requirement first, or `null` where the plan holds it. */
  otherwiseGiven: (field: string, id: string, part: string, earlier: string | null, before: string, now: string) =>
    `${earlier === null ? 'The plan holds' : `"${earlier}" gives`} ${id} with the ${part} ${quoted(before)}, and ` +
    `"${field}" gives it with the ${part} ${quoted(now)}: give it by its id alone, or the new one under an id of its own`,
  unknownItem: (field: string, id: string): string => `${field} names ${id}, and the plan holds no such item`,
  /** `way` goes from one over each it waits for back to itself. */
  circle: (field: string, way: readonly string[]): string =>
    `${field} closes a circle in which each waits for the next: ${way.join(', ')}`,
  landedAlready: (field: string, id: string): string => `${field} gives up ${id}, whose work has landed: \`undo\` takes it back`,
  /** A new requirement has no id its caller could know, so its statement names it. */
  landedBefore: (field: string, id: string, statements: readonly string[]): string =>
    `${field} gives ${id}, whose work has landed, what no item held before: ${listed(statements.map(quoted))}. There it would ` +
    'count as built, and nobody would be sent to build it: give it to a new item, or to one that has not landed',
  /** A list of requirements replaces the one before, so what it leaves out falls off its item. */
  offLanded: (id: string, requirements: readonly string[]): string =>
    `${listed(requirements)} would be on no item any more, though ${id}, which held ${requirements.length === 1 ? 'it' : 'them'}, ` +
    'has landed: name in "requirements" also what the item keeps, or place it on another one in the same call',
  /** It is given up by this call or was before. */
  itemHolds: (id: string, requirements: readonly string[]): string =>
    `${id} is given up and cannot hold ${listed(requirements)}: place ${requirements.length === 1 ? 'it' : 'each'} on ` +
    'another item in the same call',

  // A call that is refused, on the sessions
  sessionOver: (field: string, name: string): string =>
    `${field} names ${quoted(name)}, which has ended or was given up, so nothing of it changes and it gets no requirement`,
  unknownSession: (field: string, name: string, planned: readonly string[]): string =>
    `${field} names ${quoted(name)}, which is no session of the plan: ` +
    `${planned.length === 0 ? 'none is planned' : `planned are ${listed(planned)}`}, and a new one is given without a name`,
  hasBegun: (field: string, name: string): string =>
    `${field} names ${quoted(name)}, which has begun: of such a session only "requirements" change`,
  lacksBuilds: (field: string): string => `${field} is missing: one sentence says what the session builds`,
  lacksGain: (field: string): string =>
    `${field} is missing: a cut into sessions says in one sentence each what its boundary buys and what it costs`,
  bare: (field: string): string => `${field} has neither a "command" nor a "requirement", so nothing can check it`,
  needsLater: (id: string, needed: string): string =>
    `${id} needs ${needed}, which belongs to a later session: move one of the two`,
  sessionOwns: (name: string, requirements: readonly string[]): string =>
    `${name} cannot be given up while it owns ${listed(requirements)}: give each to another session in the same call`,

  /** `ahead` are the sessions that are planned and have not begun. */
  notAhead: (field: string, name: string, ahead: readonly string[]): string =>
    `${field} names ${quoted(name)}, which is no session still to come: ` +
    `${ahead.length === 0 ? 'none is planned' : `planned are ${listed(ahead)}`}, and a requirement of the open session is ` +
    'given without it',
  /** A new requirement has no id its caller could know, so its statement names it. */
  laterNeedsRuling: (statement: string, source: string): string =>
    `the source of ${quoted(statement)} is ${quoted(source)}, which the person asked for now: a later session gets it only ` +
    'with the ruling by which they want it there, named behind the sentence, as in "sentence 3, ruling 2"',
  /** The same words stand in the plan already. `holder` is their session, `null` where they are in none. */
  standsElsewhere: (field: string, name: string, id: string, holder: string | null): string =>
    `${field} names ${quoted(name)}, and the plan holds the same words already as ${id}, ` +
    (holder === null ? 'in no session: "sessions" gives it to one' : `in ${holder}: this field moves nothing`),

  carriedBySettle: (id: string, session: string): string =>
    `${id} is what the person asked for and belongs to ${session}, which has begun, so \`plan\` moves it to no later ` +
    'session: `settle` carries it there, with the number of the ruling by which the person agreed',

  // A path that is refused
  outsideProject: (field: string, path: string): string =>
    `"${field}" names ${quoted(path)}, which is no path inside the project's folder: a path is relative to that folder, ` +
    'opens with a plain name and never climbs out by ".." nor holds a part of dots and spaces alone, or is absolute ' +
    "inside the work's own design/ or specs/ folder.",
  elsewhere: (field: string, path: string, design: string, specs: string): string =>
    `"${field}" names ${quoted(path)}, which is absolute and lies neither in ${design} nor in ${specs}: a path is relative ` +
    "to the project's folder, or absolute inside one of these two.",
  notOwn: (field: string, path: string, folder: string): string =>
    `"${field}" names ${quoted(path)}, which lies neither in design/ nor in specs/ of the work's folder, ${folder}.`,
  noFile: (path: string): string => `There is no file ${path}, so no requirement was taken from it.`,

  // What it answers
  added: (items: readonly { readonly id: string; readonly title: string }[]): string =>
    `Added to the plan: ${items.map(({ id, title }) => `${id} ${quoted(title)}`).join(', ')}.`,
  requirementsAdded: (ids: readonly string[]): string => `Requirements added, in the order given: ${listed(ids)}.`,
  /** `isBuilding` is whether the open session builds, so that what the person asked for is due in it. */
  addedLater: (added: readonly { readonly id: string; readonly session: string }[], isBuilding: boolean): string =>
    `Built in a later session, so this one ends without it: ${listed(added.map(({ id, session }) => `${id} in ${session}`))}. ` +
    'Write each with its id into the specification of its session too, where it has one: whoever builds there reads that.' +
    (isBuilding
      ? ' Where a ruling in its source does not say that the person wants it later, give it back to the open session by ' +
        '"sessions" and ask them.'
      : ''),
  addedRecorded: ({ id, changes, ruling }: Pick<Amendment, 'id' | 'changes' | 'ruling'>): string =>
    `${id} records ${listed(changes.map(({ requirement }) => requirement))} as added on ruling ${String(ruling)}, which ` +
    'came after the first writer went out to build, so the handback names it.',
  /** The reason in that amendment, which the handback gives behind the word that the person decided it. */
  addedOn: (question: string | null, answer: string): string => {
    // A person reads it, so a line break becomes a space and nothing is escaped.
    const plain = (words: string): string => `"${words.replace(/\s+/g, ' ').trim()}"`
    return `you said ${plain(answer)}${question === null ? '' : `, asked ${plain(question)}`}`
  },
  nothingBuilt: 'Nothing was built on it yet.',
  /** `place` is the entry of the call in quotes, or what `line` gives. */
  matched: (found: readonly { readonly id: string; readonly place: string }[]): string =>
    'Not added, since the plan holds it with the same statement, source and proof: ' +
    `${listed(found.map(({ id, place }) => `${id} for ${place}`))}.`,
  notHeld: (met: readonly { readonly id: string; readonly line: number }[]): string =>
    `Not added, since the line bears an id that the plan does not hold: ${listed(met.map(({ id, line }) => `${id} in line ${String(line)}`))}. ` +
    'Take the id out of the line and call plan again with "from": it then gets one from the program.',
  onNoItem: (ids: readonly string[]): string =>
    `On no item now: ${listed(ids)}. Place each on one, or nobody builds it.`,
  sessionLeft: (moves: readonly { readonly id: string; readonly from: string; readonly to: string }[]): string =>
    `Moved to another session: ${listed(moves.map(({ id, from, to }) => `${id} from ${from} to ${to}`))}.`,
  needsSet: (ids: readonly string[]): string => `What it needs was set for ${listed(ids)}.`,
  changed: (names: readonly string[]): string => `Changed in the plan: ${listed(names)}.`,
  struck: (names: readonly string[]): string => `Given up in the plan: ${listed(names)}.`,
  /** The findings that were to be mended with an item that is given up. */
  freed: (ids: readonly string[]): string =>
    `Open findings that nobody mends now, since what was to mend them is given up: ${listed(ids)}. An important one ` +
    'holds back the item it was found in once more. Give each an item with `settle`, in "fix", or close it there.',
  moved: (moves: readonly { readonly id: string; readonly from: string; readonly to: string }[]): string =>
    `Moved, since a requirement sits on one item: ${moves.map(({ id, from, to }) => `${id} from ${from} to ${to}`).join(', ')}.`,
  marked: (marks: readonly (number | string)[]): string =>
    'Taken as background, so nothing is built for it: ' +
    `${listed(marks.map((mark) => (typeof mark === 'number' ? `sentence ${String(mark)} of your request` : mark)))}.`,
  sessionsAdded: (names: readonly string[]): string => `Sessions added to the plan: ${listed(names)}.`,
  waySet: 'From now on this work goes by its plan, and each part is checked at the level "thorough".',
  /** The reason in the session's record. */
  byPlan: 'It goes by a plan.',
  idsWritten: (path: string): string => `Each new line of ${path} bears its id now.`,
  otherForm: (path: string, lines: readonly number[]): string =>
    `Nothing was taken from ${lines.length === 1 ? 'line' : 'lines'} ${lines.map(String).join(', ')} of ${path}, which ${lines.length === 1 ? 'names' : 'name'} a source or a proof in another form. Write each ` +
    'requirement there on one line, as `- It adds up. · source: sentence 1 · proof: test: pnpm test`, and call plan again with "from".',
  noNewLine: (path: string): string =>
    `No line of ${path} was added: a new one opens with "- ", has no id and holds a source and a proof.`,
  /** Behind the sentence on a write that did not go through, once the plan stands. */
  idsNotWritten: (path: string): string =>
    `The plan holds the requirements, and their ids are missing in ${path}. Call plan again with "from" alone: each line ` +
    'then gets the id it has.',
  addedNotRecorded:
    'The plan was written, but what was added to it after the first writer went out to build is not recorded. Name each ' +
    'new requirement whose ruling is younger than that with `amend`, by "added" and with that ruling.',
  /** Behind the sentence on a write that did not go through, once the plan stands. */
  ledgerBehind:
    'The plan was written, but the list of what is still open does not follow it yet. Call plan again with these parts alone: the ' +
    'id of each item it gave up, with "dropped", and the name of each session that got requirements, with them.',
  wayNotWritten:
    'The plan was written, but the level this session is checked at was not changed. Call `open` with this ' +
    "work's name and the person's last words in `request`, which sets it.",
  /** Behind the sentence on a fault, once the plan stands. */
  ordersNotRead:
    'The plan was written, and whose order is older than it now could not be found out. Look yourself which agents are at ' +
    'work on what changed.',
  /** `agents` are at work or not yet landed. */
  oldOrders: (agents: readonly string[]): string =>
    `The orders of these agents are older than the plan now: ${listed(agents)}. Tell each by SendMessage what changed for ` +
    'it, or stop it. Its report answers the ids of its order.',
  /** `ids` came to the item after it was read. `by` is who made its last change, or the commit of that. */
  toBeRead: (item: string, ids: readonly string[], by: string): string => {
    const them = ids.length === 1 ? 'that' : 'those'
    return (
      `${item} was read before it had ${listed(ids)}, so it still has to be read against ${them}, by whoever read it. Once the work meets ${them}, call ` +
      `\`review\` with the stage \`slice\` and "fix" as ${by}, which gives the message for that reader. Only where the message reaches nobody, ` +
      `call \`review\` with the stage \`slice\` and the item ${item}, which orders a new reader of all of it.`
    )
  },
  /**
   * `count` are the agents still to go out in the open session, by the plan as it stands. The page of the last sentence says
   * from which number on the person is asked, and whoever builds without a planning session has not read it.
   */
  callsFor: (count: number): string =>
    `The plan now calls for ${count === 1 ? '1 more agent' : `${String(count)} more agents`} in this session, besides repairs. Once it is whole, ` +
    'that is the number for the person, also in place of one you guessed. Of their week say only what `estimate` says.' +
    (count > 100 ? ' Where several areas of it can each be used alone, read "The cut" in `guide/planning.md` before the first agent goes out.' : ''),
  nothing: 'Nothing in the plan changed.',
  /** Behind the sentence that something looked like a secret: the fields it was taken out of. */
  maskedIn: (fields: readonly string[]): string =>
    `It was taken out of ${fields.map((field) => `"${field}"`).join(', ')}.`,
  /** Behind that sentence, where a line of the file `from` was among them. */
  stillIn: (path: string): string => `It still stands in ${path}: take it out there too.`,
}

const sourceForms =
  'a source is "sentence 3", "ruling 2" or "derived: <what it follows from>", several set apart by commas, with ' +
  '"derived:" last'

/** What the call says of the fields the review is divided by. */
export const planFields = {
  tier: 'Given as "high" where a mistake in it could do real harm that nobody would see in time or that could not be undone, and as false where not. `plan-show` names each item that still needs it.',
  face: 'Whether a person sees what the item changes, true or false, a page as well as a letter, a workbook, slides or a PDF: where they do, its look is judged. `plan-show` names each item that still needs it.',
  flows:
    'The names of all flows that run through the item, or an empty list. A flow is one thing somebody does with the result, from the first step to the last outcome, such as "cancel an order and get the money back". Adding, changing and deleting the same thing is one flow.',
  stage: 'Given as "final" for a new item on which the earlier proofs run once more at the end of a work, with no path and no requirement.',
}

/** The names of the steps, as the answer gives them where one breaks. */
export const planSteps = {
  maskTexts: 'take secrets out of what was given',
  readFile: 'read the file of requirements',
  readNumbers: 'read the numbers of the sentences and the rulings',
  writePlan: 'write the plan',
  writeIds: 'write the ids into the file of requirements',
  writeAdded: 'record what was added after the first writer went out to build',
  writeLedger: 'bring the list of what is still open up to date with the plan',
  writeWay: 'write the level of the session',
  countAgents: 'count the agents the plan calls for',
  findOrders: 'look for orders that are older than the plan now',
}
