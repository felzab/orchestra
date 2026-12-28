// Says what becomes of entries of the ledger, opens those of the coordinator's own, and hands on requirements.
//
// A call is done whole or not at all: everything in it is judged first, against the ledger, the plan and the rulings as
// they stand, and the ledger's lines then go out in one write. The plan comes behind the ledger, so that a requirement
// never reads as handed on while no entry says to whom.
import type { EngineInterface } from 'claude-code'
import { isAccepted, isLetStand, isMetBeside, nobody } from '../core/covered.ts'
import { findOpenSession } from '../core/holder.ts'
import { isSessionName } from '../core/names.ts'
import { isPlanPoint } from '../core/plan-reading.ts'
import { isFinding } from '../core/questions.ts'
import {
  agentsFolder,
  amendmentsFile,
  briefFile,
  ledgerFolder,
  logFolder,
  planFile,
  reportsFolder,
  rulingsFile,
  workFile,
  workFolder,
} from '../core/paths.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asAmendment,
  asPlan,
  asReport,
  asRuling,
  asWork,
  type Amendment,
  type GivenReport,
  type LedgerEntry,
  type LedgerLine,
  type LogLine,
  openEntries,
  type Plan,
  type Report,
  type Ruling,
  stages,
  type Work,
} from '../core/records.ts'
import { landingOf, newWords } from '../core/requirement-table.ts'
import { isSavingsProposal } from '../core/savings.ts'
import { judgeRuling, standingRulings } from '../core/sources.ts'
import type { Call, Gathered, InputSchema, JsonObject, Operation, Outcome, Schema, Unreadable } from '../core/types.ts'
import { isIn } from '../io/git.ts'
import { look } from '../io/holder.ts'
import { enter, chainOf, type NewEntry, readOpen } from '../io/ledger.ts'
import { changeJson, readEntries, readJson, readLines } from '../io/store.ts'
import { closeLeft, leftName, readLeft } from '../io/waiting.ts'
import { endUnreadable, endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { maskValue } from '../io/words.ts'
import { planTexts } from '../text/plan.ts'
import { secretStrings } from '../text/secrets.ts'
import { settleByHand, settleFields, settleSteps, settleTexts } from '../text/settle.ts'
import { statusTexts } from '../text/status.ts'
import { workTexts } from '../text/work.ts'
import { repairDue } from './end-review.ts'
import { sayOnceWeighed } from './ready-line.ts'
import { stepBeside } from './sections.ts'

type Weight = NonNullable<LedgerEntry['class']>
/** The classes of a finding, the lowest first. */
const weights: readonly Weight[] = ['optional', 'minor', 'important']
/** Whether the one class is lower than the other. Where there is none, any is higher. */
const isLower = (one: Weight | undefined, other: Weight | undefined): boolean =>
  (one === undefined ? -1 : weights.indexOf(one)) < (other === undefined ? -1 : weights.indexOf(other))
/** What `classBy` holds where the coordinator gave the class. */
const byCoordinator = 'coordinator'

interface Close {
  readonly id: string
  readonly how: string
  readonly evidence?: string
}

/** The call's fields. The schema has held each to its type. */
interface Given {
  readonly open?: readonly NewEntry[]
  readonly fix?: readonly { readonly id: string; readonly item: string; readonly as?: string }[]
  readonly weigh?: readonly { readonly id: string; readonly class: Weight }[]
  readonly ask?: readonly {
    readonly id: string
    readonly text: string
    readonly options: readonly string[]
    readonly recommended: string
    readonly leaves?: string
  }[]
  readonly leave?: readonly { readonly id: string; readonly holder: string; readonly ruling?: number }[]
  readonly close?: readonly Close[]
  readonly carry?: readonly { readonly requirement: string; readonly holder: string; readonly ruling?: number }[]
}

const givenIn = (fields: JsonObject): Given => fields

/** What the coordinator opens, each kind with the fields it needs beside those of every entry, and those it may have. */
const kinds: Readonly<Record<string, { readonly needs: readonly string[]; readonly may: readonly string[] }>> = {
  finding: { needs: ['class', 'harm', 'likelihood'], may: ['proof', 'stage', 'item'] },
  action: { needs: ['trigger'], may: [] },
  step: { needs: [], may: [] },
  upstream: { needs: [], may: [] },
  question: { needs: ['options', 'recommended'], may: [] },
}
const heldBack: readonly string[] = ['dispatch', 'message']
/** Whether whoever read the requirements asks it, whose questions the coordinator settles like that one's findings. */
const isOnPlan = ({ kind, holder, agent }: LedgerEntry): boolean =>
  kind === 'question' && holder === 'coordinator' && isPlanPoint({ from: agent })
/** The kinds each field takes. A claim stands in none, since without it two agents could write one file. */
const takes: Readonly<Record<'fix' | 'weigh' | 'ask' | 'leave' | 'close', readonly string[]>> = {
  fix: ['finding'],
  weigh: ['finding'],
  ask: ['finding'],
  leave: Object.keys(kinds).filter((kind) => kind !== 'question'),
  close: [...Object.keys(kinds), ...heldBack],
}

/** How an entry ends. "handed off" is none of them: what is not done stays open. */
const ends: readonly string[] = ['fixed', 'not a defect', 'moot', 'ruled']

const text = (description?: string): Schema => ({
  type: 'string',
  minLength: 1,
  ...(description === undefined ? {} : { description }),
})
const formed = (pattern: string, description: string): Schema => ({ type: 'string', pattern, description })
const entryId = formed('^L-[1-9]\\d*$', settleFields.entry)
const itemId = formed('^S[1-9]\\d*$', settleFields.item)
const options: Schema = { type: 'array', items: text(), minItems: 2, description: settleFields.options }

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

const ofWeight: Schema = { enum: weights.toReversed(), description: settleFields.class }
const besides: Readonly<Record<string, Schema>> = {
  trigger: formed('^(?:landed:S[1-9]\\d*|reported:[^\\s/\\\\]+|slot|reset|go-on)$', settleFields.trigger),
  class: ofWeight,
  harm: text(settleFields.harm),
  likelihood: text(settleFields.likelihood),
  proof: text(settleFields.proof),
  stage: { enum: stages, description: settleFields.stage },
  item: itemId,
  options,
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
    fix: listOf(settleFields.fix, { id: entryId, item: itemId, as: text(settleFields.as) }, ['as']),
    weigh: listOf(settleFields.weigh, { id: entryId, class: ofWeight }),
    ask: listOf(
      settleFields.ask,
      {
        id: entryId,
        text: text(settleFields.text),
        options,
        recommended: text(settleFields.recommended),
        leaves: text(settleFields.leaves),
      },
      ['leaves'],
    ),
    leave: listOf(
      settleFields.leave,
      {
        id: entryId,
        holder: text(settleFields.leftTo),
        ruling: { type: 'integer', minimum: 1, description: settleFields.stays },
      },
      ['ruling'],
    ),
    close: listOf(
      settleFields.close,
      {
        id: formed('^(?:[a-z0-9-]+-)?L-[1-9]\\d*$', settleFields.left),
        how: text(settleFields.how),
        evidence: { type: 'string', description: settleFields.evidence },
      },
      // Asked for by the handler, which names the entry that lacks it.
      ['evidence'],
    ),
    carry: listOf(
      settleFields.carry,
      {
        requirement: formed('^REQ-[1-9]\\d*$', settleFields.requirement),
        holder: text(settleFields.carriedTo),
        ruling: { type: 'integer', minimum: 1, description: settleFields.ruling },
      },
      ['ruling'],
    ),
  },
  additionalProperties: false,
}

export function settle($: EngineInterface): Operation {
  return {
    name: 'settle',
    summary: 'Says what becomes of entries of the ledger, opens new ones, and hands on requirements',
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

function findMisfit({ open = [], fix = [], weigh = [], ask = [], leave = [], close = [], carry = [] }: Given): string | null {
  const count = [open, fix, weigh, ask, leave, close, carry].reduce((sum, { length }) => sum + length, 0)
  if (count === 0) return settleTexts.nothingGiven
  if (close.some(isLeft) && (count > close.length || !close.every(isLeft))) return settleTexts.apart
  for (const [index, entry] of open.entries()) {
    const at = (field: string): string => `open[${String(index)}].${field}`
    const { needs, may } = kinds[entry.kind] ?? { needs: [], may: [] }
    const lacking = needs.find((field) => !(field in entry))
    if (lacking !== undefined) return settleTexts.needs(at(lacking), entry.kind)
    const strange = Object.keys(besides).find((field) => field in entry && ![...needs, ...may].includes(field))
    if (strange !== undefined) return settleTexts.notOf(at(strange), entry.kind)
    if (entry.kind === 'question' && entry.holder !== 'person') return settleTexts.forPerson(at('holder'))
  }
  for (const [field, questions] of [['open', open], ['ask', ask]] as const) {
    const index = questions.findIndex(
      (one) => one.recommended !== undefined && one.options?.includes(one.recommended) !== true,
    )
    if (index >= 0) return settleTexts.notAnOption(`${field}[${String(index)}].recommended`)
  }
  const stray = ask.findIndex(({ leaves, options }) => leaves !== undefined && !options.includes(leaves))
  if (stray >= 0) return settleTexts.notAnOption(`ask[${String(stray)}].leaves`)
  return null
}

const failed = (said: string): Outcome => ({ kind: 'failed', text: said })

async function runSettle($: EngineInterface, call: Call): Promise<Outcome> {
  const { value, fields, fault } = await step(settleSteps.maskTexts, () => maskValue($, call, call.input, ''))
  const given = givenIn(value as JsonObject)
  const { close = [] } = given
  const outcome = close.some(isLeft) ? await settleLeft($, call, close) : await settleOwn($, call, given)
  if (outcome.kind === 'refused') return outcome
  const masked = fields.length === 0 ? null : `${secretStrings.notKept} ${planTexts.maskedIn(fields)}`
  return { ...outcome, text: ran([outcome.text, masked, fault]).text }
}

/** What the closes of a call are judged against. */
interface Closing {
  /** Each entry the call closes that is open, by the name the call gives it. */
  readonly entries: ReadonlyMap<string, LedgerEntry>
  /** The names of those that a verdict lets close as no defect, as `findTurnedDown` says. */
  readonly turnedDown: readonly string[]
  /** Those that a verdict says hold. */
  readonly upheld: readonly string[]
  /** Whether a ruling of this number counts. `null` for what an ended work left, since the ruling may stand in any work. */
  readonly stands: ((ruling: number) => boolean) | null
  /** The commits these closes name that Git holds, as `findHeld` says, or `null` where the work's session has no branch. */
  readonly commits: readonly string[] | null
}

const hasBranch = ({ sessions }: Work): boolean => typeof sessions.at(-1)?.branch === 'string'

/**
 * Whether the entry keeps the rules of a finding: one, or a question to the person that was one, which a word of theirs
 * settles. What a reader of the plan found or proposed is a question like any other.
 */
const isWeighed = (entry: LedgerEntry): boolean =>
  entry.kind === 'finding' || (entry.kind === 'question' && isFinding(entry) && !isPlanPoint(entry) && !isSavingsProposal(entry))

/**
 * The commits that a close as fixed names and that lie on one of these branches, or for `null` on whichever, since those of
 * an ended work are gone. A date or a mistyped name is none.
 */
async function findHeld($: EngineInterface, { place }: Call, closes: readonly Close[], branches: readonly string[] | null): Promise<readonly string[]> {
  const held: string[] = []
  for (const commit of closes.flatMap(({ how, evidence = '' }) => (how === 'fixed' ? commitsIn(evidence) : []))) {
    // Git calls a commit it has the ancestor of itself.
    for (const at of branches ?? [commit]) if (await isIn($, place.workspace, commit, at, 'no')) held.push(commit)
  }
  return held
}

/** Why each of these closes is refused: for its word, or for the evidence it lacks. A finding needs that of its word, and `ruled` a ruling for every kind. */
function judgeCloses(closes: readonly Close[], { entries, turnedDown, upheld, stands, commits }: Closing): readonly string[] {
  return closes.flatMap(({ id, how, evidence = '' }) => {
    if (!ends.includes(how)) return [settleTexts.wrongWord(id, how, ends)]
    const entry = entries.get(id)
    const finding = entry !== undefined && isWeighed(entry) ? entry : null
    if (evidence.trim() === '') return [settleTexts.noEvidence(id, finding === null ? null : { how, class: finding.class })]
    // Whoever reads later which ruling ended an entry finds it by these words alone, whatever its kind.
    if (how === 'ruled') {
      const number = rulingIn(evidence)
      if (number === null) return [settleTexts.namesNoRuling(id)]
      return stands === null || stands(number) ? [] : [settleTexts.noRuling(id, number)]
    }
    if (finding === null) return []
    // What nobody has weighed may matter.
    if (how === 'not a defect' && finding.class === undefined && !turnedDown.includes(id)) return [settleTexts.notWeighed(id, stands !== null)]
    // What a check upheld is a fault, however small.
    if (how === 'not a defect' && finding.class !== 'optional' && (finding.class === 'important' || upheld.includes(id)) && !turnedDown.includes(id))
      return [settleTexts.notRefuted(id, finding.class)]
    if (how === 'fixed' && commits !== null) {
      const named = commitsIn(evidence)
      if (named.length === 0) return [settleTexts.namesNoCommit(id)]
      if (!named.some((one) => commits.includes(one))) return [settleTexts.unknownCommit(id, named, stands !== null)]
    }
    return []
  })
}

/** The ruling that a close names, as every reader of one finds it. */
function rulingIn(evidence: string): number | null {
  const [, number] = /\bruling ([1-9]\d*)\b/i.exec(evidence) ?? []
  return number === undefined ? null : Number(number)
}

/** The questions among these closes that came up behind the ruling they are closed by, each with its number. */
function askedLater(closes: readonly Close[], { entries, rulings, said }: Standing): readonly (readonly [id: string, ruling: number])[] {
  return closes.flatMap(({ id, how, evidence = '' }) => {
    const entry = entries.find((one) => one.id === id)
    const ruling = how === 'ruled' && entry?.kind === 'question' ? rulingIn(evidence) : null
    if (entry === undefined || ruling === null) return []
    // One that was widened since is as old as its words.
    const [first = ruling] = rulings.find(({ numbers }) => numbers.includes(ruling))?.numbers ?? []
    const given = said.find(({ number }) => number === first)?.at ?? ''
    return Date.parse(given) < Date.parse(entry.askedAt ?? entry.at) ? [[id, ruling] as const] : []
  })
}

/** What the class of a finding and its verdicts follow from. */
interface Filed {
  /** Every report of the work, sent back ones too. */
  readonly reports: readonly Report[]
  readonly log: readonly LogLine[]
  readonly lines: readonly LedgerLine[]
}

/** The reports and the log of a work, and the files without which one of them may be missing. */
export async function readFiled($: EngineInterface, folder: string): Promise<Omit<Filed, 'lines'> & Pick<Gathered<Report>, 'unreadable'>> {
  const [reports, log] = await Promise.all([
    readEntries($, reportsFolder(folder), asReport),
    readLines($, logFolder(folder), asLogLine),
  ])
  return { reports: reports.items.map(({ value }) => value), log: log.items, unreadable: [...reports.unreadable, ...log.unreadable] }
}

/** A verdict on a finding, with the agent and the round that gave it. */
type Said = NonNullable<GivenReport['verdicts']>[number] & { readonly at: string; readonly by: string }

/** What counts of all that was said on a finding. */
interface Weighed {
  /** The newest verdict on it, by which it may close as no defect. */
  readonly newest: Said | undefined
  /** The one its class is by. Without it the class is that of whoever found it. */
  readonly rated: Said | undefined
  readonly class: LedgerEntry['class']
  /** The same without what the coordinator made of it, below which it makes it no lower. */
  readonly given: LedgerEntry['class']
}

/**
 * The class whoever found an entry gave it last, and since when. `ids` are those of `chainOf`. A line that a check caused has
 * its name and round alone in `classBy`, one of whoever found it the place in its report too, and one of the coordinator's its name.
 */
export function foundAs(lines: readonly LedgerLine[], ids: readonly string[]): { readonly class: LedgerEntry['class']; readonly at: string; readonly from: string } {
  let last: ReturnType<typeof foundAs> = { class: undefined, at: '', from: '' }
  for (const line of lines) {
    if (line.event === 'close' || !ids.includes(line.id) || line.class === undefined) continue
    // What is opened again at the class it had says nothing new.
    if (line.classBy === byCoordinator || /^\S+ \d+$/.test(line.classBy ?? '') || (line.event === 'open' && line.class === last.class)) continue
    last = { class: line.class ?? undefined, at: line.at, from: line.classBy ?? line.from ?? '' }
  }
  return last
}

/**
 * What counts on a finding, by its id or the name a report has for it. It follows from what is filed alone, so it is the
 * same in whatever order the reports were judged. A verdict counts once its report is accepted, and until whoever found the
 * finding gives it another class. The class is that of the newest one that rates it, which neither `refuted` nor
 * `not-judged` does, and where that one names none, the finder's, or else that of an earlier one. One on an entry that ended
 * rates what that was opened again as. What the coordinator raised it to counts beside these, until one of them gives a class anew.
 */
export function weighing({ reports, log, lines }: Filed): (id: string) => Weighed {
  const filedAt = new Map(reports.map(({ name, round, at }) => [`${name} ${String(round)}`, at]))
  const all = reports
    .filter(({ name, round }) => isAccepted(name, round, log))
    .flatMap((one): readonly Said[] =>
      'unstructured' in one ? [] : (one.verdicts ?? []).map((said) => ({ ...said, at: one.at, by: `${one.name} ${String(one.round)}` })),
    )
    .sort((one, other) => Date.parse(one.at) - Date.parse(other.at))
  return (id) => {
    const ids = chainOf(lines, id)
    const found = foundAs(lines, ids)
    const since = Date.parse(filedAt.get(found.from.split(' ', 2).join(' ')) ?? found.at)
    const said = all.filter(({ entry, at }) => ids.includes(entry) && !(since > Date.parse(at)))
    const rating = said.filter(({ verdict }) => verdict === 'corrected' || verdict === 'confirmed')
    const rated = rating.at(-1)
    const earlier = rating.findLast((one) => one.class !== undefined)
    const given = rated?.class ?? found.class ?? earlier?.class
    const givenAt = rated?.class !== undefined ? Date.parse(rated.at) : found.class !== undefined ? since : Date.parse(earlier?.at ?? '')
    const own = lines.findLast((line): line is Exclude<LedgerLine, { readonly event: 'close' }> => line.event !== 'close' && ids.includes(line.id) && line.classBy === byCoordinator)
    const raised = own === undefined || Date.parse(own.at) < givenAt ? undefined : (own.class ?? undefined)
    return { newest: said.findLast(({ entry }) => entry === id), rated, given, class: isLower(given, raised) ? raised : given }
  }
}

/**
 * The names of the entries whose newest verdict in an accepted report of these works is `refuted` or corrects the class to
 * `optional`, those that it says hold, and the files that cannot be read. `nameOf` gives an entry's name from the one a report of that folder has
 * for it. They are read only where one of the closes needs such a verdict.
 */
async function findTurnedDown(
  $: EngineInterface,
  closes: readonly Close[],
  works: readonly { readonly folder: string; readonly nameOf: (entry: string) => string }[],
): Promise<Gathered<string> & { readonly upheld: readonly string[] }> {
  if (!closes.some(({ how }) => how === 'not a defect')) return { items: [], upheld: [], unreadable: [] }
  const read = await Promise.all(
    works.map(async ({ folder, nameOf }) => {
      const [filed, ledger] = await Promise.all([readFiled($, folder), readLines($, ledgerFolder(folder), asLedgerLine)])
      const weigh = weighing({ ...filed, lines: ledger.items })
      const named = filed.reports.flatMap((one) => ('unstructured' in one ? [] : (one.verdicts ?? []).map(({ entry }) => entry)))
      const checked = [...new Set(named)].flatMap((entry) => {
        const { newest, class: weight } = weigh(entry)
        return newest === undefined ? [] : [{ ...newest, class: weight, name: nameOf(entry) }]
      })
      return { checked, unreadable: filed.unreadable }
    }),
  )
  const all = read.flatMap(({ checked }) => checked).sort((one, other) => Date.parse(one.at) - Date.parse(other.at))
  const newest = new Map(all.map((one) => [one.name, one]))
  const turnedDown = [...newest.values()].filter(({ verdict, class: weight }) => verdict === 'refuted' || (verdict === 'corrected' && weight === 'optional'))
  const upheld = [...newest.values()].filter((one) => !turnedDown.includes(one) && one.verdict !== 'not-judged')
  return { items: turnedDown.map(({ name }) => name), upheld: upheld.map(({ name }) => name), unreadable: read.flatMap(({ unreadable }) => unreadable) }
}

/**
 * Each of these findings with the class below which the coordinator makes it no lower, and the files that cannot be read. One of
 * those may hold a check, so then that is the class it has.
 */
async function findGiven($: EngineInterface, folder: string, ids: readonly string[]): Promise<Gathered<Pick<LedgerEntry, 'id' | 'class'>>> {
  if (ids.length === 0) return { items: [], unreadable: [] }
  const [filed, { items: lines }] = await Promise.all([readFiled($, folder), readLines($, ledgerFolder(folder), asLedgerLine)])
  const weigh = weighing({ ...filed, lines })
  const held = new Map(openEntries(lines).map((entry) => [entry.id, entry.class]))
  const items = ids.map((id) => ({ id, class: filed.unreadable.length === 0 ? weigh(id).given : held.get(id) }))
  return { items, unreadable: filed.unreadable }
}

const twiceIn = (ids: readonly string[]): readonly string[] =>
  [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map(settleTexts.twice)

// What an ended work left

async function settleLeft($: EngineInterface, call: Call, closes: readonly Close[]): Promise<Outcome> {
  const refusals = [...twiceIn(closes.map(({ id }) => id))]
  const found = await Promise.all(closes.map(async (one) => ({ ...one, left: await readLeft($, call, one.id) })))
  const held = await look($, call)
  // No agent can be ordered in a work that has ended, so one of the work at hand says it too, by the entry's longer name.
  const here =
    held.kind === 'holds'
      ? [{ folder: workFolder(call.place.roots, held.held.work), nameOf: (entry: string) => entry }]
      : []
  for (const { left, ...one } of found) {
    const { id } = one
    const entry = left.kind === 'found' ? left.value : null
    const folder = workFolder(call.place.roots, entry?.work ?? '')
    const own = { folder, nameOf: (name: string) => leftName(entry?.work ?? '', name) }
    const turnedDown = await findTurnedDown($, [one], entry === null ? [] : [own, ...here])
    const work = entry === null ? null : await readJson($, workFile(folder), asWork)
    const why = judgeCloses([one], {
      ...{ entries: new Map(entry === null ? [] : [[id, entry]]), turnedDown: turnedDown.items, upheld: turnedDown.upheld, stands: null },
      commits: work?.kind === 'found' && hasBranch(work.value) ? await findHeld($, call, [one], null) : null,
    })
    refusals.push(...why, ...(why.length === 0 ? [] : turnedDown.unreadable.map(nameFile)))
    if (left.kind === 'missing') refusals.push(settleTexts.notLeft(id))
    if (left.kind === 'unreadable') refusals.push(nameFile(left.file))
  }
  if (refusals.length > 0) return refuse(refusals.join(' '))
  const closed: Close[] = []
  for (const { left, ...one } of found) {
    if (left.kind !== 'found') continue
    const unwritten = endUnwritten(
      await step(settleSteps.closeLeft, () => closeLeft($, call, left.value, one.how, one.evidence ?? '')),
    )
    if (unwritten !== null) {
      return failed(ran([unwritten.text, closed.length > 0 ? settleTexts.closed(closed) : null]).text)
    }
    closed.push(one)
  }
  return ran([settleTexts.closed(closed)])
}

// The work this conversation holds

/** What a call is judged against. */
interface Standing {
  readonly work: Work
  readonly entries: readonly LedgerEntry[]
  readonly plan: Plan | null
  /** The rulings that count. */
  readonly rulings: ReturnType<typeof standingRulings>
  /** Every ruling of the work. */
  readonly said: readonly Ruling[]
  readonly amendments: readonly Amendment[]
  /** The triggers of the call that name an agent without an order. */
  readonly strangers: readonly string[]
  /** The entries that a verdict lets close as no defect. */
  readonly turnedDown: readonly string[]
  /** Those that a verdict says hold. */
  readonly upheld: readonly string[]
  /** The commits the call names that lie on the session's branch or an agent's, or `null` where the session has no branch. */
  readonly commits: readonly string[] | null
  /** The class of each finding the call weighs, as `findGiven` has it. */
  readonly given: readonly Pick<LedgerEntry, 'id' | 'class'>[]
}

async function settleOwn($: EngineInterface, call: Call, given: Given): Promise<Outcome> {
  const held = await look($, call)
  if (held.kind !== 'holds') return failed(statusTexts.noWork)
  const folder = workFolder(call.place.roots, held.held.work)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.kind === 'missing') return refuse(workTexts.noWork(held.held.work))
  if (work.value.end !== null) return refuse(settleTexts.workEnded(work.value.name))

  const [ledger, plan, rulings, amendments, turnedDown, classes] = await Promise.all([
    readOpen($, call),
    readJson($, planFile(folder), asPlan),
    readLines($, rulingsFile(folder), asRuling),
    readLines($, amendmentsFile(folder), asAmendment),
    findTurnedDown($, given.close ?? [], [{ folder, nameOf: (entry) => entry }]),
    findGiven($, folder, (given.weigh ?? []).map(({ id }) => id)),
  ])
  const branch = work.value.sessions.at(-1)?.branch ?? null
  // The reader of a writer's work can call a finding mended before that has landed.
  const helpers = branch === null ? [] : (await readEntries($, agentsFolder(folder), asHelper)).items
  const branches = [branch, ...helpers.map(({ value }) => value.branch)].flatMap((one) => (one == null ? [] : [`refs/heads/${one}`]))
  const strangers: string[] = []
  for (const { trigger = '' } of given.open ?? []) {
    const [, agent] = /^reported:(.+)$/.exec(trigger) ?? []
    if (agent !== undefined && !(await $.fs.exists(briefFile(folder, agent)))) strangers.push(trigger)
  }
  const standing: Standing = {
    work: work.value,
    entries: ledger.items,
    plan: plan.kind === 'found' ? plan.value : null,
    rulings: standingRulings(rulings.items),
    said: rulings.items,
    amendments: amendments.items,
    strangers,
    turnedDown: turnedDown.items,
    upheld: turnedDown.upheld,
    given: classes.items,
    commits: branch === null ? null : await findHeld($, call, given.close ?? [], branches),
  }
  const refusals = judge(given, standing)
  if (refusals.length > 0) {
    // What a call names may stand in a line or a file that cannot be read.
    const shut: Unreadable[] = [...ledger.unreadable, ...rulings.unreadable, ...turnedDown.unreadable, ...classes.unreadable]
    if (plan.kind === 'unreadable') shut.push(plan.file)
    return refuse([...refusals, ...shut.map(nameFile)].join(' '))
  }
  return write($, call, folder, given, standing)
}

/** Each reason for which nothing of the call is done. */
function judge(given: Given, standing: Standing): readonly string[] {
  const { open = [], fix = [], weigh = [], ask = [], leave = [], close = [], carry = [] } = given
  const items = new Map((standing.plan?.items ?? []).map((item) => [item.id, item]))
  const stands = (ruling: number): boolean => standing.rulings.some(({ numbers }) => numbers.includes(ruling))
  // One may be weighed and closed at once.
  const weighed = new Map(weigh.map((one) => [one.id, one.class]))
  const entries = new Map(standing.entries.map((entry) => [entry.id, { ...entry, class: weighed.get(entry.id) ?? entry.class }]))
  const refusals = [
    ...twiceIn([...fix, ...ask, ...leave, ...close].map(({ id }) => id)),
    // One may be weighed and given its item at once.
    ...twiceIn(weigh.map(({ id }) => id)),
    ...twiceIn(carry.map(({ requirement }) => requirement)),
    ...judgeCloses(close, { entries, turnedDown: standing.turnedDown, upheld: standing.upheld, stands, commits: standing.commits }),
    ...leave.flatMap(({ id, ruling }) =>
      ruling === undefined || stands(ruling) ? [] : [settleTexts.noRuling(id, ruling)],
    ),
    ...leave.flatMap(({ id, holder }) => {
      const entry = entries.get(id)
      const isAllowed = entry === undefined || (isMetBeside(entry) && !weigh.some((one) => one.id === id))
      return holder !== nobody || isAllowed ? [] : [settleTexts.notToNobody(id)]
    }),
    ...standing.strangers.map(settleTexts.noAgent),
    ...weigh.flatMap(({ id, class: weight }) => {
      const least = standing.given.find((one) => one.id === id)?.class
      const entry = entries.get(id)
      return entry !== undefined && isWeighed(entry) && isLower(weight, least ?? 'minor') ? [settleTexts.tooLow(id, weight, least)] : []
    }),
  ]
  for (const [field, named] of Object.entries({ fix, weigh, ask, leave, close })) {
    const allowed = takes[field as keyof typeof takes]
    for (const { id } of named) {
      const entry = entries.get(id)
      const { kind } = entry ?? {}
      if (entry === undefined || kind === undefined) refusals.push(settleTexts.notOpen(id))
      else if (!allowed.includes(kind) && !(field === 'ask' && isOnPlan(entry)) && !(field === 'weigh' && isWeighed(entry))) refusals.push(settleTexts.notTaken(field, id, kind, allowed))
      else if (heldBack.includes(kind) && close.some((one) => one.id === id && one.how !== 'moot'))
        refusals.push(settleTexts.onlyMoot(id))
    }
  }
  // A finding that is opened with its item has no id yet, so its text names it.
  const opened = open.map((entry) => ({ id: JSON.stringify(entry.text), item: entry.item }))
  for (const { id, item } of [...fix, ...opened]) {
    if (item === undefined) continue
    const planned = items.get(item)
    if (planned === undefined) refusals.push(settleTexts.noItem(id, item))
    else if (planned.dropped !== undefined) refusals.push(settleTexts.givenUp(id, item))
  }
  for (const { trigger = '' } of open) {
    // The trigger comes too where the item was given up, so such an item is no reason.
    const [, item] = /^landed:(.+)$/.exec(trigger) ?? []
    if (item !== undefined && !items.has(item)) refusals.push(settleTexts.noItem(`"${trigger}"`, item))
  }
  return [...refusals, ...carry.flatMap((one) => judgeCarried(one, standing))]
}

function judgeCarried(
  { requirement: id, holder, ruling }: NonNullable<Given['carry']>[number],
  { work, plan, rulings }: Standing,
): readonly string[] {
  const requirement = plan?.requirements?.find((one) => one.id === id)
  if (requirement === undefined) return [settleTexts.noRequirement(id)]
  const refusals: string[] = []
  if (requirement.dropped !== undefined || requirement.notBuilt !== undefined) refusals.push(settleTexts.isOver(id))
  const { source } = requirement
  const bar = judgeRuling(source, ruling, rulings)
  if (ruling === undefined) {
    if (bar === 'needed') refusals.push(settleTexts.needsRuling(id, source))
  } else if (bar === 'notStanding') refusals.push(settleTexts.noRuling(id, ruling))
  else if (bar === 'notLater') refusals.push(settleTexts.notLater(id, ruling, source))
  const isAhead =
    plan?.sessions.some(({ name, state }) => name === holder && state === 'planned') === true &&
    !work.sessions.some(({ name }) => name === holder)
  // The coordinator is the session that ends without it.
  if (holder === 'coordinator' || (isSessionName(work.name, holder) && !isAhead))
    refusals.push(settleTexts.notAhead(id, holder))
  return refusals
}

async function write(
  $: EngineInterface,
  call: Call,
  folder: string,
  given: Given,
  standing: Standing,
): Promise<Outcome> {
  const { open = [], fix = [], weigh = [], ask = [], leave = [], close = [], carry = [] } = given
  // A requirement that no later session of this work takes outlives the work as a step alone.
  const steps: NewEntry[] = []
  const moved: { readonly id: string; readonly fields: { readonly holder: string; readonly text: string } }[] = []
  const over: { readonly id: string; readonly how: string; readonly evidence: string }[] = []
  const statementOf = (requirement: string): string =>
    standing.plan?.requirements?.find(({ id }) => id === requirement)?.statement ?? ''
  /** What the call says of an entry itself holds, whoever has its requirement from now on. */
  const named = [...fix, ...ask, ...leave, ...close].map(({ id }) => id)
  /** The carried ones that are known not to be met. */
  const notMet: string[] = []
  for (const { requirement, holder } of carry) {
    // That it is not met is its holder's from now on.
    const unmet = standing.entries.filter((entry) => entry.kind === 'finding' && entry.requirement === requirement)
    const left = unmet.filter(({ id }) => !named.includes(id))
    over.push(...left.map(({ id }) => ({ id, how: 'moot', evidence: holder })))
    if (unmet.some(({ id }) => !close.some((one) => one.id === id))) notMet.push(requirement)
    const before = standing.entries.filter((entry) => entry.kind === 'step' && entry.requirement === requirement)
    // One that the call closes is over, and whoever has the requirement now gets a step of their own.
    const opened = before.find(({ id }) => !close.some((one) => one.id === id))
    if (isSessionName(standing.work.name, holder)) {
      // Whoever was to see to it need not any more.
      if (opened !== undefined && !named.includes(opened.id)) over.push({ id: opened.id, how: 'moot', evidence: holder })
      continue
    }
    const items = (standing.plan?.items ?? []).filter((one) => one.dropped === undefined && one.requirements.includes(requirement))
    const isLanded = items.length > 0 && items.every(({ landed }) => landed !== undefined)
    const statement = statementOf(requirement)
    const notShown = settleTexts.notShown(requirement, statement)
    // What landed may be the old words, and without a branch nothing says of an item that it was made.
    const isOpen = isLanded ? newWords(requirement, standing.amendments) !== undefined : items.length > 0 && !hasBranch(standing.work)
    // The finding that it is not met closed as it was carried the first time.
    const isUnsure = unmet.length > 0 || before.some(({ text: told }) => told === notShown) || isOpen
    const told = isUnsure
      ? notShown
      : isLanded
        ? settleTexts.toTry(requirement, statement, holder)
        : settleTexts.step(requirement, statement)
    if (opened === undefined) steps.push({ kind: 'step', text: told, holder, requirement })
    else moved.push({ id: opened.id, fields: { holder, text: told } })
  }
  /** A question of an agent's says where it came from only once it is the person's. */
  const fromOf = (id: string) => {
    const entry = standing.entries.find((one) => one.id === id)
    return entry !== undefined && isOnPlan(entry) ? { from: entry.agent } : {}
  }
  /** Given once more without a sentence, it is mended as the finding asks. */
  const mendedAs = (id: string, as: string | null) =>
    as === null && standing.entries.find((one) => one.id === id)?.mendedAs === undefined ? {} : { mendedAs: as }
  const mended = close.filter(({ id, how }) => how === 'fixed' && !fix.some((one) => one.id === id))
  // What is small is mended in one repair with the rest of it, and the next is counted by that, though `end` was not asked yet.
  const repaired = [...fix, ...mended].map(({ id }) => id)
  const due = repaired.length === 0 ? null : await repairDue($, folder, repaired)
  const inRepair = (id: string) => (due?.ids.includes(id) === true ? { repair: due.repair } : {})
  const lines = {
    open: [...open, ...steps],
    change: [
      ...mended.flatMap(({ id }) => (due?.ids.includes(id) === true ? [{ id, fields: inRepair(id) }] : [])),
      // The person's word that it may stay ends with whatever else becomes of it.
      ...fix.map(({ id, item, as = null }) => ({ id, fields: { item, holder: 'coordinator', ruling: null, ...inRepair(id), ...mendedAs(id, as) } })),
      ...weigh.map((one) => ({ id: one.id, fields: { class: one.class, classBy: byCoordinator } })),
      // Else the next landing of an item it had would close it as fixed.
      ...ask.map(({ id, leaves = null, ...question }) => ({
        id,
        fields: { ...question, ...fromOf(id), leaves, kind: 'question', holder: 'person', item: null, ruling: null },
      })),
      ...leave.map(({ id, holder, ruling = null }) => ({ id, fields: { holder, ruling, item: null } })),
      ...moved,
    ],
    close: [...close.map(({ id, how, evidence = '' }) => ({ id, how, evidence })), ...over],
  }
  /** Whether `end` asks for the person's word on it. A review's findings are its result, and a point on the plan is no fault. */
  const needsWord = ({ id, holder, ruling }: (typeof leave)[number]): boolean => {
    const entry = standing.entries.find((one) => one.id === id)
    if (holder !== 'person' || ruling !== undefined || standing.work.kind === 'review' || entry?.kind !== 'finding') return false
    return (entry.class === 'important' || entry.from !== undefined) && !isSavingsProposal(entry) && !isPlanPoint(entry)
  }
  const toNobody = leave.filter(({ holder }) => holder === nobody).map(({ id }) => id)
  const toSomebody = leave.filter(({ id }) => !toNobody.includes(id))
  const unasked = leave.filter(needsWord).map(({ id }) => id)
  const entered = await step(settleSteps.writeLedger, () => enter($, call, lines))
  if (entered?.kind !== 'entered') return endUnwritten(entered) ?? failed(statusTexts.noWork)
  // What they said may stay waits for nobody.
  const theirs = [
    ...lines.change.flatMap(({ id, fields }) => ('holder' in fields && fields.holder === 'person' && !('ruling' in fields && fields.ruling !== null) ? [id] : [])),
    ...lines.open.flatMap(({ holder }, index) => (holder === 'person' ? [entered.ids[index] ?? ''] : [])),
  ]
  const isAsked = ask.length > 0 || lines.open.some(({ kind }) => kind === 'question')
  // Either may come first, and nothing here says which finding a question covers.
  const beside = theirs.length === 0 ? [] : (await readOpen($, call)).items.filter(({ holder }) => holder === 'person')
  const isNew = ({ id }: LedgerEntry): boolean => theirs.includes(id)
  const questions = beside.filter((entry) => entry.kind === 'question' && (!isAsked || isNew(entry))).map(({ id }) => id)
  const held = beside.filter((entry) => entry.kind === 'finding' && !isLetStand(entry) && (isAsked || isNew(entry))).map(({ id }) => id)
  const said = [
    lines.open.length > 0
      ? settleTexts.opened(lines.open.map(({ kind }, index) => ({ id: entered.ids[index] ?? '', kind })))
      : null,
    fix.length > 0 ? settleTexts.toBeFixed(fix) : null,
    weigh.length > 0 ? settleTexts.weighed(weigh) : null,
    ask.length > 0 ? settleTexts.asked(ask.map(({ id }) => id)) : null,
    toSomebody.length > 0 ? settleTexts.left(toSomebody) : null,
    toNobody.length > 0 ? settleTexts.leftToNobody(toNobody) : null,
    theirs.length > 0 ? settleTexts.waitsOnThem(theirs) : null,
    questions.length > 0 && held.length > 0 ? settleTexts.askedTwice(questions, held) : null,
    unasked.length > 0 ? settleTexts.leftUnasked(unasked) : null,
    lines.close.length > 0 ? settleTexts.closed(lines.close) : null,
    ...askedLater(close, standing).map(([id, ruling]) => settleTexts.askedLater(id, ruling)),
  ]
  // What becomes the person's, or is important, is more to say to them than the ready line has.
  const isNews = theirs.length > 0 || [...open, ...weigh].some((one) => one.class === 'important')
  const session = findOpenSession(standing.work)
  if (carry.length === 0) {
    const reply =
      isNews || session === null
        ? []
        : await stepBeside($, call, 'settle', settleSteps.sayReply, () => sayOnceWeighed($, call, { work: standing.work.name, folder, session }))
    return ran([...said, ...reply])
  }

  const written = await step(settleSteps.writePlan, () =>
    changeJson($, call, planFile(folder), asPlan, (old) => ({
      requirements: (old?.requirements ?? []).map((one) => {
        const to = carry.find(({ requirement }) => requirement === one.id)
        if (to === undefined) return one
        const session = isSessionName(standing.work.name, to.holder) ? { session: to.holder } : {}
        // Its finding closes here, so the plan alone says so to whoever has it next.
        const isUnmet = old !== null && notMet.includes(one.id)
        const landing = isUnmet ? landingOf(one.id, old) : one.carried?.unmet
        const unmet = landing == null ? {} : { unmet: landing }
        // What showed it to hold on that landing was wrong.
        const evidence = isUnmet && one.evidence ? { evidence: one.evidence.filter((each) => each.landing !== landing) } : {}
        return { ...one, ...session, ...evidence, carried: { holder: to.holder, ruling: to.ruling ?? null, ...unmet } }
      }),
    })),
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) {
    const alone = said.some((one) => one !== null) ? settleTexts.carryAlone : null
    return failed(ran([unwritten.text, alone, ...said]).text)
  }
  const carried = carry.map((one) => ({ ...one, statement: statementOf(one.requirement) }))
  return ran([...said, settleTexts.carried(carried)])
}

/** The commits a close names as its evidence, each by its whole name or its first digits, of which git shows seven. */
export const commitsIn = (evidence: string): readonly string[] => evidence.match(/\b[0-9a-f]{7,64}\b/g) ?? []
