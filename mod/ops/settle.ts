// Opens entries of the ledger that are Claude's own, and says how one is done with.
//
// A call is done whole or not at all: everything in it is judged first, against the ledger and the rulings as they stand, and
// the ledger's lines then go out in one write.
import type { EngineInterface } from 'claude-code'
import { briefFile, rulingsFile, workFile, workFolder } from '../core/paths.ts'
import { isForPerson } from '../core/questions.ts'
import { asRuling, asWork, type LedgerEntry, type Ruling } from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import type { Call, InputSchema, JsonObject, Operation, Outcome, Schema } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { enter, type NewEntry, readOpen } from '../io/ledger.ts'
import { readJson, readLines } from '../io/store.ts'
import { closeLeft, readLeft } from '../io/waiting.ts'
import { endUnreadable, endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { maskValue } from '../io/words.ts'
import { secretStrings } from '../text/secrets.ts'
import { settleByHand, settleFields, settleSteps, settleTexts } from '../text/settle.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'

interface Close {
  readonly id: string
  readonly how: string
  readonly evidence?: string
}

/** The call's fields. The schema has held each to its type. */
interface Given {
  readonly open?: readonly NewEntry[]
  readonly close?: readonly Close[]
}

const givenIn = (fields: JsonObject): Given => fields

/** What Claude opens, each kind with the fields it needs beside those of every entry. Any other field is another kind's. */
const kinds: Readonly<Record<string, readonly string[]>> = {
  action: ['trigger'],
  step: [],
  upstream: [],
  question: ['options', 'recommended'],
}
const heldBack: readonly string[] = ['dispatch', 'message']
/** What a call closes. A finding stands in the ledger of a work that began with an earlier version of orchestra. */
const closable: readonly string[] = [...Object.keys(kinds), 'finding', ...heldBack]

/** How an entry ends. "handed off" is none of them: what is not done stays open. */
const ends: readonly string[] = ['fixed', 'not a defect', 'moot', 'ruled']

const text = (description?: string): Schema => ({
  type: 'string',
  minLength: 1,
  ...(description === undefined ? {} : { description }),
})
const formed = (pattern: string, description: string): Schema => ({ type: 'string', pattern, description })

const listOf = (description: string, properties: Readonly<Record<string, Schema>>, optional: string[] = []): Schema => ({
  type: 'array',
  description,
  items: {
    type: 'object',
    properties,
    required: Object.keys(properties).filter((name) => !optional.includes(name)),
    additionalProperties: false,
  },
})

const besides: Readonly<Record<string, Schema>> = {
  trigger: formed('^(?:reported:[^\\s/\\\\]+|slot|reset|go-on)$', settleFields.trigger),
  options: { type: 'array', items: text(), minItems: 2, description: settleFields.options },
  recommended: text(settleFields.recommended),
}

const input: InputSchema = {
  type: 'object',
  properties: {
    open: listOf(
      settleFields.open,
      { kind: { enum: Object.keys(kinds) }, text: text(settleFields.text), holder: text(settleFields.holder), ...besides },
      Object.keys(besides),
    ),
    close: listOf(
      settleFields.close,
      {
        id: formed('^(?:[a-z0-9-]+-)?L-[1-9]\\d*$', settleFields.entry),
        how: text(settleFields.how),
        evidence: { type: 'string', description: settleFields.evidence },
      },
      // Asked for by the handler, which names the entry that lacks it.
      ['evidence'],
    ),
  },
  additionalProperties: false,
}

export function settle($: EngineInterface): Operation {
  return {
    name: 'settle',
    summary: 'Opens entries of the ledger, and closes those that are done with',
    input,
    findMisfit: (given) => findMisfit(givenIn(given)),
    callers: ['coordinator'],
    // What an ended work left is closed from any conversation, whoever has the folder.
    changes: (given) => ((given.close ?? []) as unknown as readonly Close[]).some(isLeft) ? 'outside the work' : 'the work',
    handler: (call) => runSettle($, call),
    byHand: settleByHand,
  }
}

/** Whether a close names an entry of the project's list, which bears its work's name in front of its id. */
const isLeft = ({ id }: Close): boolean => !id.startsWith('L-')

function findMisfit({ open = [], close = [] }: Given): string | null {
  if (open.length + close.length === 0) return settleTexts.nothingGiven
  if (close.some(isLeft) && (open.length > 0 || !close.every(isLeft))) return settleTexts.apart
  for (const [index, entry] of open.entries()) {
    const at = (field: string): string => `open[${String(index)}].${field}`
    const needs = kinds[entry.kind] ?? []
    const lacking = needs.find((field) => !(field in entry))
    if (lacking !== undefined) return settleTexts.needs(at(lacking), entry.kind)
    const strange = Object.keys(besides).find((field) => field in entry && !needs.includes(field))
    if (strange !== undefined) return settleTexts.notOf(at(strange), entry.kind)
    if (entry.kind !== 'question') continue
    if (!isForPerson({ ...entry, id: '', at: '' })) return settleTexts.forPerson(at('holder'))
    if (entry.recommended !== undefined && entry.options?.includes(entry.recommended) !== true) return settleTexts.notAnOption(at('recommended'))
  }
  return null
}

const failed = (said: string): Outcome => ({ kind: 'failed', text: said })

async function runSettle($: EngineInterface, call: Call): Promise<Outcome> {
  const { value, fields, fault } = await step(settleSteps.maskTexts, () => maskValue($, call, call.input, ''))
  const given = givenIn(value as JsonObject)
  const { close = [] } = given
  const outcome = close.some(isLeft) ? await settleLeft($, call, close) : await settleOwn($, call, given)
  if (outcome.kind === 'refused') return outcome
  const masked = fields.length === 0 ? null : `${secretStrings.notKept} ${secretStrings.maskedIn(fields)}`
  return { ...outcome, text: ran([outcome.text, masked, fault]).text }
}

/**
 * Why each of these closes is refused: for its word, or for the evidence it lacks. `stands` says whether a ruling of this
 * number counts. Of what an ended work left nobody can say, since the ruling may stand in any work.
 */
function judgeCloses(closes: readonly Close[], stands: (ruling: number) => boolean = () => true): readonly string[] {
  const ids = closes.map(({ id }) => id)
  const twice = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map(settleTexts.twice)
  const faults = closes.flatMap((one) => {
    const { id, how, evidence = '' } = one
    if (!ends.includes(how)) return [settleTexts.wrongWord(id, how, ends)]
    if (evidence.trim() === '') return [settleTexts.noEvidence(id)]
    // Whoever reads later which ruling ended an entry finds it by these words alone.
    if (how !== 'ruled') return []
    const ruling = rulingOf(one)
    if (ruling === null) return [settleTexts.namesNoRuling(id)]
    return stands(ruling) ? [] : [settleTexts.noRuling(id, ruling)]
  })
  return [...twice, ...faults]
}

/** The ruling that a close names, as every reader of one finds it, or `null`. */
function rulingOf({ how, evidence = '' }: Close): number | null {
  const [, number] = (how === 'ruled' && /\bruling ([1-9]\d*)\b/i.exec(evidence)) || []
  return number === undefined ? null : Number(number)
}

/** The questions among these closes that came up behind the ruling they are closed by, a sentence for each. */
function sayAskedLater(closes: readonly Close[], entries: readonly LedgerEntry[], rulings: readonly Ruling[]): readonly string[] {
  return closes.flatMap((close) => {
    const { id } = close
    const entry = entries.find((one) => one.id === id)
    const ruling = rulingOf(close)
    if (entry?.kind !== 'question' || ruling === null) return []
    // One that was widened since is as old as its words.
    const [first = ruling] = standingRulings(rulings).find(({ numbers }) => numbers.includes(ruling))?.numbers ?? []
    const given = rulings.find(({ number }) => number === first)?.at ?? ''
    return Date.parse(given) < Date.parse(entry.askedAt ?? entry.at) ? [settleTexts.askedLater(id, ruling)] : []
  })
}

/** Closes what ended works left. */
async function settleLeft($: EngineInterface, call: Call, closes: readonly Close[]): Promise<Outcome> {
  const found = await Promise.all(closes.map(async (one) => ({ ...one, left: await readLeft($, call, one.id) })))
  const refusals = [
    ...judgeCloses(closes),
    ...found.flatMap(({ id, left }) => (left.kind === 'missing' ? [settleTexts.notLeft(id)] : left.kind === 'unreadable' ? [nameFile(left.file)] : [])),
  ]
  if (refusals.length > 0) return refuse(refusals.join(' '))
  const closed: Close[] = []
  for (const { left, ...one } of found) {
    if (left.kind !== 'found') continue
    const unwritten = endUnwritten(await step(settleSteps.closeLeft, () => closeLeft($, call, left.value, one.how, one.evidence ?? '')))
    if (unwritten !== null) return failed(ran([unwritten.text, closed.length > 0 ? settleTexts.closed(closed) : null]).text)
    closed.push(one)
  }
  return ran([settleTexts.closed(closed)])
}

/** Opens and closes entries of the work this conversation holds. */
async function settleOwn($: EngineInterface, call: Call, { open = [], close = [] }: Given): Promise<Outcome> {
  const held = await look($, call)
  if (held.kind !== 'holds') return failed(statusTexts.noWork)
  const folder = workFolder(call.place.roots, held.held.work)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.kind === 'missing') return refuse(workTexts.noWork(held.held.work))
  if (work.value.end !== null) return refuse(settleTexts.workEnded(work.value.name))

  const [ledger, rulings] = await Promise.all([readOpen($, call), readLines($, rulingsFile(folder), asRuling)])
  const strangers = await Promise.all(open.map(({ trigger = '' }) => findStranger($, folder, trigger)))
  const refusals = [
    ...judgeCloses(close, (ruling) => standingRulings(rulings.items).some(({ numbers }) => numbers.includes(ruling))),
    ...close.flatMap(({ id, how }) => {
      const kind = ledger.items.find((entry) => entry.id === id)?.kind
      if (kind === undefined) return [settleTexts.notOpen(id)]
      if (!closable.includes(kind)) return [settleTexts.notTaken(id, kind)]
      return heldBack.includes(kind) && how !== 'moot' ? [settleTexts.onlyMoot(id)] : []
    }),
    ...strangers.flatMap((one) => (one === null ? [] : [settleTexts.noAgent(one)])),
  ]
  if (refusals.length > 0) {
    // What a call names may stand in a line that cannot be read.
    return refuse([...refusals, ...[...ledger.unreadable, ...rulings.unreadable].map(nameFile)].join(' '))
  }

  const lines = { open, close: close.map(({ id, how, evidence = '' }) => ({ id, how, evidence })) }
  const entered = await step(settleSteps.writeLedger, () => enter($, call, lines))
  if (entered?.kind !== 'entered') return endUnwritten(entered) ?? failed(statusTexts.noWork)
  const opened = open.map((entry, index) => ({ ...entry, id: entered.ids[index] ?? '' }))
  const theirs = opened.filter(({ holder }) => holder === 'person').map(({ id }) => id)
  return ran([
    opened.length > 0 ? settleTexts.opened(opened) : null,
    theirs.length > 0 ? settleTexts.waitsOnThem(theirs) : null,
    close.length > 0 ? settleTexts.closed(close) : null,
    ...sayAskedLater(close, ledger.items, rulings.items),
  ])
}

/** The trigger that names an agent without an order, or `null`. */
async function findStranger($: EngineInterface, folder: string, trigger: string): Promise<string | null> {
  const [, agent] = /^reported:(.+)$/.exec(trigger) ?? []
  return agent === undefined || (await $.fs.exists(briefFile(folder, agent))) ? null : trigger
}
