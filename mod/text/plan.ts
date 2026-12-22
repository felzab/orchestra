// What the coordinator or the person reads where `plan` is called.
import { proofKinds, type ProofKind, type Session } from '../core/records.ts'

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
  itemHolds: (id: string, requirements: readonly string[]): string =>
    `${id} cannot be given up while it holds ${listed(requirements)}: place each on another item in the same call`,

  // A call that is refused, on the sessions
  sessionOver: (field: string, name: string): string =>
    `${field} names ${quoted(name)}, which has ended or was given up, so nothing of it changes and it gets no requirement`,
  unknownSession: (field: string, name: string, planned: readonly string[]): string =>
    `${field} names ${quoted(name)}, which is no session of the plan: ` +
    `${planned.length === 0 ? 'none is planned' : `planned are ${listed(planned)}`}, and a new one is given without a name`,
  hasBegun: (field: string, name: string): string =>
    `${field} names ${quoted(name)}, which has begun: of such a session only "requirements" and "way" change`,
  wayOfLater: (field: string): string =>
    `${field} is given for a session that is not open: \`open\` takes the level once that session begins`,
  wayAndReason: (field: string): string => `${field} and "wayReason" are given together, or neither is`,
  lacksBuilds: (field: string): string => `${field} is missing: one sentence says what the session builds`,
  lacksGain: (field: string): string =>
    `${field} is missing: a cut into sessions says in one sentence each what its boundary buys and what it costs`,
  bare: (field: string): string => `${field} has neither a "command" nor a "requirement", so nothing can check it`,
  needsLater: (id: string, needed: string): string =>
    `${id} needs ${needed}, which belongs to a later session: move one of the two`,
  sessionOwns: (name: string, requirements: readonly string[]): string =>
    `${name} cannot be given up while it owns ${listed(requirements)}: give each to another session in the same call`,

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
  needsSet: (ids: readonly string[]): string => `What it needs was set for ${listed(ids)}.`,
  changed: (names: readonly string[]): string => `Changed in the plan: ${listed(names)}.`,
  struck: (names: readonly string[]): string => `Given up in the plan: ${listed(names)}.`,
  moved: (moves: readonly { readonly id: string; readonly from: string; readonly to: string }[]): string =>
    `Moved, since a requirement sits on one item: ${moves.map(({ id, from, to }) => `${id} from ${from} to ${to}`).join(', ')}.`,
  marked: (marks: readonly (number | string)[]): string =>
    `Marked as context: ${listed(marks.map((mark) => (typeof mark === 'number' ? `sentence ${String(mark)}` : mark)))}.`,
  sessionsAdded: (names: readonly string[]): string => `Sessions added to the plan: ${listed(names)}.`,
  waySet: (way: Session['way']): string => `The open session is checked at the level ${way} from now on.`,
  idsWritten: (path: string): string => `Each new line of ${path} bears its id now.`,
  noNewLine: (path: string): string => `${path} holds no line that is still to be added.`,
  /** Behind the sentence on a write that did not go through, once the plan stands. */
  idsNotWritten: (path: string): string =>
    `The plan holds the requirements, and their ids are missing in ${path}. Call plan again with "from" alone: each line ` +
    'then gets the id it has.',
  wayNotWritten: 'The plan was written, and the level was not changed. Call plan again with "way" and "wayReason" alone.',
  /** `agents` are at work or not yet landed. */
  oldOrders: (agents: readonly string[]): string =>
    `The orders of these agents are older than the plan now: ${listed(agents)}. Tell each by SendMessage what changed for ` +
    'it, or stop it. Its report answers the ids of its order.',
  nothing: 'The plan was written, and nothing in it changed.',
  /** Behind the sentence that something looked like a secret: the fields it was taken out of. */
  maskedIn: (fields: readonly string[]): string =>
    `It was taken out of ${fields.map((field) => `"${field}"`).join(', ')}.`,
  /** Behind that sentence, where a line of the file `from` was among them. */
  stillIn: (path: string): string => `It still stands in ${path}: take it out there too.`,
}

const sourceForms =
  'a source is "sentence 3", "ruling 2" or "derived: <what it follows from>", several set apart by commas, with ' +
  '"derived:" last'

/** The names of the steps, as the answer gives them where one breaks. */
export const planSteps = {
  maskTexts: 'take secrets out of what was given',
  readFile: 'read the file of requirements',
  readNumbers: 'read the numbers of the sentences and the rulings',
  writePlan: 'write the plan',
  writeIds: 'write the ids into the file of requirements',
  writeWay: 'write the level of the session',
  findOrders: 'look for orders that are older than the plan now',
}
