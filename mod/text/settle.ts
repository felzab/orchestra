// What Claude or the person reads where `settle` is called.
import { secretStrings } from './secrets.ts'
import { noteByHand } from './work.ts'

const listed = (parts: readonly string[]): string => parts.join(', ')
/** A text of the caller's, so that a line break in it cannot word a line of orchestra's own. */
const quoted = (words: string): string => JSON.stringify(words)

/** What each field is, as the tool shows it and a misfit names it. */
export const settleFields = {
  open: 'New entries. Where one is refused none is opened.',
  text: 'What is to be done. For a question, the question as it is put to the person.',
  holder: 'Who holds it: coordinator, which is you, person, or somebody outside. A question takes person.',
  trigger: "For an action, what it waits for: reported:NAME for an agent's answer, slot, reset or go-on.",
  options: 'For a question: what the person can choose from.',
  recommended: 'For a question: the one of its options that is recommended.',
  close: 'Entries that are done with. Where one is refused none is closed.',
  entry: 'the id of an entry such as L-7, or shop-L-7 for one that the ended work shop left',
  how: 'One of: fixed, not a defect, moot, ruled.',
  evidence:
    'What shows it. For fixed what was done, such as the commit; for not a defect the reason; for moot why it no longer matters; for ruled the number of the ruling, such as ruling 7.',
}

export const settleTexts = {
  // What the schema cannot say. Each is a clause without a full stop.
  nothingGiven: 'it names no entry',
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
  notTaken: (id: string, kind: string): string => `${id} is of the kind ${quoted(kind)}, which closes by itself.`,
  wrongWord: (id: string, how: string, words: readonly string[]): string =>
    `${id} cannot be closed as ${quoted(how)}, only as one of these: ${listed(words)}. An entry that is not done with stays open and needs nothing.`,
  onlyMoot: (id: string): string => `${id} is held back for an agent, so it closes as moot and is then not sent.`,
  noEvidence: (id: string): string => `${id} was given no evidence.`,
  namesNoRuling: (id: string): string => `${id} closes as ruled only with the number of a ruling as evidence, such as "ruling 7".`,
  noRuling: (id: string, ruling: number): string => `${id} names the ruling ${String(ruling)}, and none of that number stands.`,
  noAgent: (trigger: string): string => `${quoted(trigger)} names no agent that has an order in this work.`,

  // What was done
  opened: (entries: readonly { readonly id: string; readonly kind: string }[]): string =>
    `Opened: ${listed(entries.map(({ id, kind }) => `${id} (${kind})`))}.`,
  waitsOnThem: (ids: readonly string[]): string =>
    `${listed(ids)} ${ids.length === 1 ? 'waits' : 'wait'} on the person from now on: the reply that ends this turn names ${ids.length === 1 ? 'it' : 'each'} ` +
    'in plain words, unless they have answered by then.',
  closed: (entries: readonly { readonly id: string; readonly how: string }[]): string =>
    `Closed: ${listed(entries.map(({ id, how }) => `${id} as ${how}`))}.`,
  /** Of a question that an older ruling answers, or was taken to answer. */
  askedLater: (id: string, ruling: number): string =>
    `Ruling ${String(ruling)} is older than the question ${id}: where its words do not answer that question, put it to the person now with the ask tool.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const settleSteps = {
  maskTexts: 'take secrets out of the entries',
  writeLedger: 'write the ledger of the work',
  closeLeft: 'close what an ended work left',
}

export const settleByHand: readonly string[] = [
  `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
  'For each entry of the ledger that is done with, write its id, how it ended, as fixed, not a defect, moot or ruled, and the evidence.',
  'For each new entry, write its kind, its text and who holds it, and for an action what it waits for.',
  "For an entry that an ended work left, such as shop-L-7, write its evidence into the byhand.md of that work, and delete the one file of that name below waiting/ in orchestra's data folder.",
  noteByHand,
]
