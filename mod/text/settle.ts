// What the coordinator or the person reads where `settle` is called.
import { namedAtMost } from './end-waiting.ts'
import { secretStrings } from './secrets.ts'
import { noteByHand } from './work.ts'

const listed = (parts: readonly string[]): string => parts.join(', ')
/** A text of the caller's, so that a line break in it cannot word a line of orchestra's own. */
const quoted = (words: string): string => JSON.stringify(words)

/** What becomes of a question that an agent asked, which stands in the ledger as one from the start. */
export const answerAgent =
  'Put one that only the person can answer to them with the ask tool, and then close it as ruled with `settle`. Answer any other with a message to the agent, or close it with `settle` where it is settled'

/** What each field is, as the tool shows it and a misfit names it. */
export const settleFields = {
  open: "New entries of the coordinator's own. Where one is refused none is opened.",
  text: 'What is to be done or was found. For a question, the question as it is put to the person.',
  holder: 'Who holds it: coordinator, person, a session of the plan, or a report or party outside. A question takes person.',
  trigger:
    "For an action, what it waits for: landed:S7 for an item of the plan, reported:NAME for an agent's report, slot, reset or go-on.",
  class: 'For a finding: how much it matters.',
  harm: 'For a finding: what goes wrong.',
  likelihood: 'For a finding: how likely that is, and by what evidence.',
  proof: 'For a finding: what shows it.',
  stage: 'For a finding: the stage of the review that found it. Left out where none did.',
  item: "An item of the plan, such as S7. The item's next landing whose work begins after this call closes the finding as fixed.",
  options: 'For a question: what the person can choose from.',
  recommended: 'For a question: the one of its options that is recommended.',
  leaves:
    'The one of the options by which a fault stays as it is. Where the person takes it, the finding stays open with them by itself. Left out for a saving.',
  fix: 'Findings that are fixed in this session, each with the item that fixes it.',
  as: 'Only where you decided on something else than what the finding asks for: that, in one sentence with its reason. Whoever reads the repair holds it against this.',
  weigh:
    'Findings that matter more than their class says, or that have no class, each with the one it has from now on. Whoever found one still reads its repair. ' +
    'None gets a lower class than whoever found it or an accepted check gave it, and one without a class is never made optional.',
  ask: 'Findings that are put to the person, or questions of whoever read the requirements. Each becomes a question to them under its own id.',
  leave: 'Findings, actions, steps and upstream faults that stay open, each with who holds it from now on.',
  leftTo:
    'Who holds it: coordinator, person, a session of the plan, or a report or party outside. Or nobody, for what an agent met beside its task, where it ' +
    'lies outside the request and harms nothing the request touches: nobody is asked, and the closing message names it. What touches the wish ' +
    "or could do anybody real harm is the person's.",
  stays: 'Where the person said that it may stay as it is, with person as its holder: the number of that ruling.',
  close: 'Entries that are done with. Where one is refused none is closed.',
  how: 'One of: fixed, not a defect, moot, ruled.',
  evidence:
    'What shows it. For fixed the commit that fixed it; for moot a text that names the command that shows that its place is gone; for ruled the number of the ruling, such as ruling 7; for not a defect the verdict that refuted it, by the name of its agent; with a verdict that corrected its class to optional, that and the reason in words; for a finding of a lower class that no agent checked the reason in words. One without a class is weighed first.',
  entry: 'the id of an entry such as L-7',
  left: 'the id of an entry such as L-7, or shop-L-7 for one that the ended work shop left',
  carry: 'Requirements this session ends without, each with who holds it from now on.',
  requirement: 'an id such as REQ-7',
  carriedTo: 'A planned session that has not begun, person, or a report or party outside.',
  ruling: "The number of the person's ruling that allows it, needed where the requirement comes from their words. It is later than those words.",
}

/** What the evidence of a finding that ends in this way has to name. */
const lacking = ({ how, class: weight }: { readonly how: string; readonly class?: string | undefined }): string => {
  if (how === 'fixed') return 'the commit that fixed it'
  if (how === 'ruled') return "the number of the person's ruling"
  if (how === 'moot') return 'the command that shows that its place is gone'
  return weight === 'important' ? 'the verdict that refuted it, or that corrected its class to optional' : 'the reason in words'
}

export const settleTexts = {
  // What the schema cannot say. Each is a clause without a full stop.
  nothingGiven: 'it names no entry and no requirement',
  needs: (field: string, kind: string): string => `"${field}" is missing: an entry of the kind ${kind} needs it`,
  notOf: (field: string, kind: string): string => `"${field}" is no field of an entry of the kind ${kind}`,
  forPerson: (field: string): string =>
    `"${field}" takes person, since a question opened here is one to the person: an agent's own is entered by itself`,
  notAnOption: (field: string): string => `"${field}" is none of the options of its question`,
  apart: 'what an ended work left, such as shop-L-7, is closed in a call that holds nothing else',

  // Why a call is refused
  workEnded: (work: string): string =>
    `The work "${work}" has ended. What it left open stands in the project's list, and settle closes an entry there by ` +
    `its name, such as ${work}-L-7.`,
  twice: (id: string): string => `${id} is named twice in this call.`,
  notOpen: (id: string): string => `No entry ${id} is open in the ledger of this work.`,
  notLeft: (name: string): string => `No entry ${name} stands in the list of what ended works left for this project.`,
  notTaken: (field: string, id: string, kind: string, takes: readonly string[]): string =>
    `${id} is of the kind ${quoted(kind)}, and "${field}" takes only these: ${listed(takes)}.` +
    (kind === 'claim' ? " A claim on a file ends with its agent's work." : kind === 'question' ? ` A question is entered as one already. ${answerAgent}.` : ''),
  wrongWord: (id: string, how: string, words: readonly string[]): string =>
    `${id} cannot be closed as ${quoted(how)}, only as one of these: ${listed(words)}. An entry that is not done with stays open and needs nothing.`,
  onlyMoot: (id: string): string => `${id} is held back for an agent, so it closes as moot and is then not sent.`,
  /** `finding` is `null` for an entry of another kind. */
  noEvidence: (id: string, finding: { readonly how: string; readonly class?: string | undefined } | null): string =>
    `${id} was given no evidence${finding === null ? '' : `: name ${lacking(finding)}`}.`,
  notRefuted: (id: string, weight: string | undefined): string =>
    `${id} is ${weight === 'important' ? 'a finding of class important' : 'a finding that an agent checked and upheld'}, so it closes as "not a defect" only once an agent on the job check-finding has called it refuted, or corrected its class to optional, in a report that you accepted with \`judge\`. A verdict counts no more once a later report of whoever found it gives it another class. Where none counts, order one agent for all findings that stand so, and name each to it as it is named here.`,
  /** `isHere` is whether it is of the work at hand, where it can be weighed. */
  notWeighed: (id: string, isHere: boolean): string =>
    `${id} has no class, so nobody has said how much it matters, and it does not close as "not a defect" yet. ` +
    (isHere
      ? 'Give it one with "weigh", here or before: important where it could do real harm that nobody would see in time or that could not be undone, or gives a wrong result that nobody would notice, else minor.'
      : 'Its work has ended, so an agent on the job check-finding has to call it refuted first.'),
  namesNoCommit: (id: string): string =>
    `${id} closes as fixed only with the commit that fixed it as evidence, such as 4d5e6f7. Where it was mended outside Git, as in a setting on a website, close it as moot, and name the command or the page that shows that the fault is gone.`,
  /** `isHere` is whether it is of the work at hand, whose branches are known. */
  unknownCommit: (id: string, commits: readonly string[], isHere: boolean): string =>
    `${id} closes as fixed only with a commit that Git holds${isHere ? " on the session's branch or a writer's" : ''}, and ${listed(commits)} is none. Look the commit up with git log, and name the one that fixed it.`,
  namesNoRuling: (id: string): string => `${id} closes as ruled only with the number of a ruling as evidence, such as "ruling 7".`,
  noItem: (named: string, item: string): string => `${named} names ${item}, and the plan holds no such item.`,
  givenUp: (id: string, item: string): string => `${id} cannot be fixed by ${item}, which was given up.`,
  /** `given` is what whoever found it or a check says, and `undefined` where nobody gave it a class. */
  tooLow: (id: string, weight: string, given: string | undefined): string =>
    `${id} cannot be made ${weight}: ` +
    (given === undefined
      ? 'nobody has given it a class yet, so it counts as a fault'
      : `whoever found it, or an accepted check of it, calls it ${given}`) +
    '. Only an agent on the job check-finding, or a later report of whoever found it, can say that it matters less.',
  /** Of anything but what an agent met beside its task, or that is weighed in the same call. */
  notToNobody: (id: string): string =>
    `${id} cannot be left to nobody: only what an agent met beside its task can, without a class and with no requirement. Have it mended, or ask the person whether it may stay.`,
  noAgent: (trigger: string): string => `${quoted(trigger)} names no agent that has an order in this work.`,
  noRequirement: (id: string): string => `The plan holds no requirement ${id}.`,
  needsRuling: (id: string, source: string): string =>
    `${id} comes from the person's words (${quoted(source)}), so it is carried only with the number of their ruling that allows it.`,
  notLater: (id: string, ruling: number, source: string): string =>
    `${id} names the ruling ${String(ruling)}, which is not later than the words it comes from (${quoted(source)}), so it cannot allow leaving it out: ask them whether it may wait. ` +
    'A new wish that they want in a later session goes there from the start, by `plan` with the field "session" of its requirement.',
  isOver: (id: string): string => `${id} was dropped or is not built by an amendment, so there is nothing to carry.`,
  noRuling: (id: string, ruling: number): string =>
    `${id} names the ruling ${String(ruling)}, and none of that number stands.`,
  notAhead: (id: string, holder: string): string =>
    `${id} cannot go to ${quoted(holder)}: its holder is a planned session of this work that has not begun, the person, or a report or party outside.`,

  /** Behind the sentence on `plan.json`, where the rest of the call stands in the ledger. */
  carryAlone:
    'The rest of the call is done, as it stands below. So do not make the whole call again: give the field carry alone once more.',

  // What was done
  opened: (entries: readonly { readonly id: string; readonly kind: string }[]): string =>
    `Opened: ${listed(entries.map(({ id, kind }) => `${id} (${kind})`))}.`,
  toBeFixed: (entries: readonly { readonly id: string; readonly item: string }[]): string =>
    `Given to the item that fixes it: ${listed(entries.map(({ id, item }) => `${id} to ${item}`))}. Each stays open and ` +
    "closes by itself at that item's next landing whose work begins after now. That landing closes all of them, so give a " +
    'finding that gets a commit of its own only right before that commit.',
  weighed: (entries: readonly { readonly id: string; readonly class: string }[]): string =>
    `The ledger holds these classes now: ${listed(entries.map((one) => `${one.id} is ${one.class}`))}.`,
  asked: (ids: readonly string[]): string => `Now a question to the person: ${listed(ids)}.`,
  left: (entries: readonly { readonly id: string; readonly holder: string; readonly ruling?: number }[]): string =>
    `Left open: ${listed(entries.map(({ id, holder, ruling }) => `${id} with ${quoted(holder)}${ruling === undefined ? '' : ` by ruling ${String(ruling)}`}`))}.`,
  /** What Claude left by itself, so that the person can still say otherwise. */
  leftToNobody: (ids: readonly string[]): string =>
    `Left as ${ids.length === 1 ? 'it is' : 'they are'}, since ${ids.length === 1 ? 'it lies' : 'they lie'} outside the request: ${listed(ids)}. Nobody is asked, and the closing message names ${ids.length === 1 ? 'it' : 'each'}.`,
  /** Whatever the call gave to the person, but for what they said may stay. */
  waitsOnThem: (ids: readonly string[]): string =>
    `${listed(ids)} ${ids.length === 1 ? 'waits' : 'wait'} on the person from now on: the reply that ends this turn names ${ids.length === 1 ? 'it' : 'each'} ` +
    'in plain words, unless they have answered by then.',
  /** `held` are the findings the person is to decide on. One that a question covers would be put to them twice. */
  askedTwice: (questions: readonly string[], held: readonly string[]): string => {
    const more = held.length - namedAtMost
    return (
      `Where ${questions.join(' or ')} covers a finding that the person holds (${listed(held.slice(0, namedAtMost))}${more > 0 ? ` and ${String(more)} more` : ''}), ` +
      'close that finding with `settle` as `moot`, with the number of the question as its evidence, so that they are not asked twice.'
    )
  },
  /** Of findings that went to the person without a ruling, which `end` would name otherwise. */
  leftUnasked: (ids: readonly string[]): string =>
    `${listed(ids)} ${ids.length === 1 ? 'holds' : 'hold'} the end of the session open until the person has said that ${ids.length === 1 ? 'it' : 'they'} ` +
    'may stay: record their yes with `rule`, and make the same call with its number as "ruling".',
  closed: (entries: readonly { readonly id: string; readonly how: string }[]): string =>
    `Closed: ${listed(entries.map(({ id, how }) => `${id} as ${how}`))}.`,
  /** Of a question that an older ruling answers, or was taken to answer. */
  askedLater: (id: string, ruling: number): string =>
    `Ruling ${String(ruling)} is older than the question ${id}: where its words do not answer that question, put it to the person now with the ask tool.`,
  carried: (
    entries: readonly { readonly requirement: string; readonly statement: string; readonly holder: string }[],
  ): string =>
    `Carried: ${listed(entries.map(({ requirement: id, statement, holder }) => `${id} (${quoted(statement)}) to ${quoted(holder)}`))}.`,
  /** The text of the entry that holds a carried requirement for the person or somebody outside. */
  step: (id: string, statement: string): string => `Still to do, since this work did not build it: ${statement} (${id})`,
  /** The same where an agent called it not met, or where nothing says what of it was made. */
  notShown: (id: string, statement: string): string => `Not yet shown to be as planned: ${statement} (${id})`,
  /** The same once the work has built it, which nobody has shown to hold. */
  toTry: (id: string, statement: string, holder: string): string =>
    `Built, and still to be tried${holder === 'person' ? ' by you' : ''}: ${statement} (${id})`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const settleSteps = {
  maskTexts: 'take secrets out of the entries',
  writeLedger: 'write the ledger of the work',
  writePlan: 'write into the plan who holds a requirement',
  closeLeft: 'close what an ended work left',
  sayReply: 'see whether anything is left to say to the person',
}

export const settleByHand: readonly string[] = [
  `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
  'For each entry of the ledger, write its id with what becomes of it: the item of the plan that fixes it; or the class it has ' +
    'from now on, where it matters more than was said or had none; or that the person is asked, with the question, its options, the recommended one and the one that leaves it as it is; or who holds it from now on, with the ' +
    'number of the ruling where the person said that it may stay, or nobody for what an agent met beside its task and lies outside the request; or that it is closed, as fixed, not a defect, moot or ' +
    'ruled, with the evidence. Close no claim of an agent on a file, and close a finding of class important as not a ' +
    'defect only where an accepted report of an agent on the job check-finding calls it refuted or corrects its class to optional, ' +
    'and one without a class only once you gave it one.',
  'For each new entry, write its kind, its text and who holds it. Add for an action what it waits for, and for a ' +
    'finding its class, its harm and how likely it is.',
  "For each requirement this session ends without, write its id and who holds it. Where its source is the person's " +
    'words, carry it only on their yes, and write the number of that ruling.',
  "For an entry that an ended work left, such as shop-L-7, write its evidence into the byhand.md of that work, and delete the one file of that name below waiting/ in orchestra's data folder.",
  noteByHand,
]
