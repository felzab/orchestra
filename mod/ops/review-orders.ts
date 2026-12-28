// Writes the orders of the readers of a stage, and has what they read stand as it is while work goes on.
//
// Nothing is written before everything that can refuse the call has been asked. Then come the item of the stage, the orders,
// the stage in the session's record and last what is read, so that a call that breaks off leaves no open stage without
// orders. The same call made again takes back the orders nobody went out with and ends as the first would have.
import type { EngineInterface } from 'claude-code'
import { isLetStand, nobody } from '../core/covered.ts'
import { jobOf } from '../core/forecast.ts'
import { getsTree, type Job, typeOf } from '../core/jobs.ts'
import { asOneLine } from '../core/one-line.ts'
import { lineOf, readFacts } from '../core/order.ts'
import { planFile, rulingsFile, workFile } from '../core/paths.ts'
import { isStage, isTriedOnce, planReaders, type ReaderPlan, type ReadersAsked } from '../core/readers.ts'
import {
  asPlan,
  asRuling,
  asWork,
  type LedgerEntry,
  openEntries,
  type Plan,
  type PlannedItem,
  type SessionStage,
  type Stage,
} from '../core/records.ts'
import { standingRulings } from '../core/sources.ts'
import type { BriefPart, Call, ChecklistRule, Outcome, Passable, ReadingFacts, Written } from '../core/types.ts'
import { isUnderWay, nextName, readOrders } from '../io/agents.ts'
import { checklistsOf, dataPaths } from '../io/checklists.ts'
import { readSettings } from '../io/config.ts'
import { folderOf, freeze, moveTree, nameOf } from '../io/frozen-copy.ts'
import { historyOf } from '../io/history.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { isGivenMore, type Stand as Readings } from '../io/readings.ts'
import { removeFolder } from '../io/remove-folder.ts'
import { changeJson, inTurn, readLines, removeFile, writeText } from '../io/store.ts'
import { nameFile, endUnreadable, endUnwritten, ran, refuse, step } from '../io/work.ts'
import { isOfLarge, orderSteps as steps, partTexts, readerTexts, reviewAnswers as texts, soFarTexts } from '../text/review-orders.ts'
import { giveCall, nameEnd, once, writeBrief } from './brief.ts'
import { gateStand } from './gate-stand.ts'
import { clearOrders, findUnread, leftUnread, lookAtReaders } from './review-end.ts'
import { findOpened, PartShut } from './review-parts.ts'
import { askedIn, findTarget, gateRefusal, isMeant, readStand, type Stand, type Target, unusedRefusal } from './review-span.ts'
import { commitsIn } from './settle.ts'

export { readerParts } from './review-parts.ts'

/** What an order is rendered from beside its facts, as `brief` has it too. */
export interface OrderLists {
  readonly parts: readonly BriefPart[]
  readonly rules: readonly ChecklistRule[]
}

/** What the last reading of a work brings of its own, since it spans sessions: what is read, and who reads it. */
export interface OwnReaders {
  readonly findTarget: (stand: Stand, kept: SessionStage | null) => Promise<Target | string>
  readonly chooseReaders: (asked: Asked) => Promise<readonly Reader[] | Outcome>
}

/** What readers are chosen by. `rest` is the stage whose leavings are given out, where that is all. */
interface Asked {
  readonly lists: OrderLists
  readonly stand: Stand
  readonly target: Target
  readonly rest: SessionStage | null
}

/** One order still to be written. */
interface Reader {
  readonly plan: ReaderPlan
  readonly paths: readonly string[]
  readonly isFace: boolean
  /** The names of its checklists. */
  readonly lists: readonly string[]
  readonly notes?: string
  /** Who left what it reads. */
  readonly of?: string
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

/** Calls for several parts can come at once, and each counts the stages before it. */
export function orderReaders(
  $: EngineInterface,
  call: Call,
  lists: OrderLists,
  own: OwnReaders | null = null,
): Promise<Outcome | Passable> {
  return inTurn(turnOf(call), () => orderOnce($, call, lists, own, false))
}

export const turnOf = ({ place }: Call): string => `${place.workspace}: the stages of its review`

async function orderOnce($: EngineInterface, call: Call, lists: OrderLists, own: OwnReaders | null, isPassed: true): Promise<Outcome>
async function orderOnce(
  $: EngineInterface,
  call: Call,
  lists: OrderLists,
  own: OwnReaders | null,
  isPassed: false,
): Promise<Outcome | Passable>
async function orderOnce(
  $: EngineInterface,
  call: Call,
  lists: OrderLists,
  own: OwnReaders | null,
  isPassed: boolean,
): Promise<Outcome | Passable> {
  const live = await step(steps.look, () => findLiveSession($, call))
  if (live === null) return failed(texts.noSession)
  if (live.kind === 'plan') return ran([texts.ofPlan])
  const stand = await step(steps.look, () => readStand($, live))
  if ('kind' in stand) return stand
  /** What the call did, with what else of the review waits for somebody. `but` is the stage that the answer is about. */
  const tell = async (outcome: Outcome, but: SessionStage | null = null, later: string | null = null): Promise<Outcome> => {
    if (outcome.kind !== 'ran') return outcome
    return ran([outcome.text, later, ...(await step(steps.look, () => describeForgotten($, stand, but)))])
  }
  // The last reading is due by the level of any session, and `orderFinal` has asked for that.
  if (live.session.way === 'quick' && own === null) return tell(ran([texts.atQuick]))
  const { stage, item } = askedIn(call)
  const isShared = item === undefined && stage !== 'slice'
  const standing = isShared ? await step(steps.look, () => findShared($, call, stand, stage)) : null
  const begun = standing === null ? null : await step(steps.look, () => howFar($, stand, standing))
  if (begun !== null && 'kind' in begun) return begun
  const look = (kept: SessionStage | null) => step(steps.look, () => (own === null ? findTarget($, call, stand, kept) : own.findTarget(stand, kept)))
  // The commit stays from the moment somebody reads there.
  const going = begun?.hasBegun === true ? standing : null
  const found = await look(going)
  if (typeof found === 'string') return refuse(found)
  // What was read at a lower level is read anew, and nothing of it is a rest.
  const isLow = stage === 'whole' && going !== null && begun?.hasReport === true && isBelowLevel(going, stand, found)
  const isUsedUp = stage === 'exercise' && going !== null && begun !== null && isAllIn(begun)
  const target = isLow || isUsedUp ? await look(null) : found
  if (typeof target === 'string') return refuse(target)

  const open = isLow ? null : (standing ?? (isShared ? null : findOpen(stand, stage, (id) => isSame(target, id))))
  const come = open === null ? null : open === standing ? begun : await step(steps.look, () => howFar($, stand, open))
  if (come !== null && 'kind' in come) return come
  const isFresh = come?.hasBegun === false
  // The whole goes on once one has reported, for what that one left, and any other stage is read anew once each has.
  const goesOn = stage === 'whole' || own !== null
  const isRead = come !== null && (goesOn ? come.hasReport : isAllIn(come))
  if (open !== null && come !== null && !isFresh && !isRead) {
    const calls = await step(steps.look, () => callsFor($, call, stand, come.unsent))
    return refuse([texts.stillOut(nameOf(open), goesOn), texts.awaited(nameOf(open), come), ...calls].join('\n\n'))
  }
  const rest = isRead && goesOn ? open : null
  const kept = isFresh ? open : rest
  const later = open === null || target.later.length === 0 ? null : texts.later(nameOf(open), target.later)
  if (rest !== null && own === null && live.session.way !== 'thorough') return tell(ran([texts.leftToNobody(nameOf(rest))]), null, later)

  // A judgement may show that nothing is left to be read.
  const isUnmoved = open?.commit === target.commit
  if (stage === 'slice' && isUnmoved && come !== null && isRead && come.unjudged.length > 0) return tell(ran([texts.readBefore(come.unjudged)]))
  const asked: Asked = { lists, stand, target, rest }
  const chosen = await step(steps.choose, () => (own === null ? chooseReaders($, call, asked) : own.chooseReaders(asked)))
  if ('kind' in chosen) return tell(chosen, null, later)
  const before = stage === 'slice' && (open === null || isRead) ? await step(steps.look, () => readersBefore($, call, stand, target, { open, count: chosen.length })) : null
  if (before !== null) return tell(ran([texts.readBefore(before)]))
  if (chosen.some(({ plan: { questions, harm } }) => questions.includes('harm') && harm === undefined)) return refuse(texts.harmMissing)
  // What stood at a stage before has passed.
  const isAsked = !isPassed && rest === null
  const red = isAsked ? await step(steps.gate, () => gateRefusal($, call, stand, target)) : null
  const unused = isAsked && stage === 'slice' ? unusedRefusal(stand, target) : null
  const reasons = [red, unused].filter((one) => one !== null)
  if (reasons.length === 0) {
    const written = await writeStage($, call, { lists, stand, target, kept, readers: chosen, isRest: rest !== null })
    return tell(written, isFresh ? open : null, later)
  }
  return {
    ...{ kind: 'refused', refusal: { reason: reasons.join('\n\n'), instead: null, isPassable: true }, others: [], work: live.work },
    goOn: () => inTurn(turnOf(call), () => orderOnce($, call, lists, own, true)),
  }
}

// What stands of the stage

const isOfStage = ({ plan }: Stand, id: string): boolean => (plan.items ?? []).some((one) => one.id === id && isStage(one))

/** The open stage over all of the work that this call goes on with. */
async function findShared($: EngineInterface, call: Call, stand: Stand, kind: Stage): Promise<SessionStage | null> {
  for (const one of (stand.live.session.stages ?? []).toReversed()) {
    if (one.stage === kind && one.endedAt === undefined && isOfStage(stand, one.item) && (await isMeant($, call, stand, one))) return one
  }
  return null
}

const findOpen = ({ live }: Stand, kind: Stage, isIt: (item: string) => boolean): SessionStage | null =>
  (live.session.stages ?? []).findLast(({ stage, item, endedAt }) => stage === kind && endedAt === undefined && isIt(item)) ??
  null

/** Whether a stage read this target: the plan's item, or a part of a review that this one takes the place of. */
const isSame = ({ on, replaces }: Target, id: string): boolean => ('id' in on ? on.id === id : replaces.includes(id))

/**
 * Who has read this item or this part at this very commit, as many as are called for now, or `null`. Where it has other
 * files by now, the level calls for a second reader, or one left something unread, it is read once more.
 */
async function readersBefore(
  $: EngineInterface,
  call: Call,
  stand: Stand,
  target: Target,
  { open, count }: { readonly open: SessionStage | null; readonly count: number },
): Promise<readonly string[] | null> {
  const { live, plan, readings } = stand
  const { on, commit, base } = target
  const last = live.session.stages?.findLast((one) => one.stage === 'slice' && isSame(target, one.item))
  if (last === undefined || (last.endedAt === undefined && last !== open)) return null
  const part = plan.items?.find((one) => one.id === last.item)
  // What it was given since nobody has held it against.
  if ('id' in on && isGivenMore(stand, on)) return null
  const areSame = 'id' in on || on.paths.every((path) => part?.paths.includes(path) === true)
  if (!areSame || last.commit !== commit || last.base !== base || last.readers.length < count) return null
  // A report that was sent back is no reading, for a landing and at the end too.
  const names = last.readers.map((name) => readings.findLast(({ reader, isReread }) => reader === name && !isReread)?.name)
  const { chains } = await lookAtReaders($, live, last)
  const left = await leftUnread($, call, live, last, chains)
  return left.items.length > 0 || names.includes(undefined) ? null : names.filter((name) => name !== undefined)
}

/** Whether a stage of the whole was read at a lower level than the session has by now: `thorough` has readers of the intent. */
const isBelowLevel = ({ item, readers }: SessionStage, { live }: Stand, { isInCommit, isOnePart }: Target): boolean =>
  live.session.way === 'thorough' && !(isInCommit && isOnePart) && !readers.some((name) => jobOf(item, name) === 'review-intent')

/** The names of those whose report a stage still waits for, each the last who took the reading up. */
interface Awaited {
  /** Nobody has gone out with the order. */
  readonly unsent: readonly string[]
  /** Its start is held back, and named once it may go on. */
  readonly held: readonly string[]
  readonly atWork: readonly string[]
  /** It ended, or was stopped, before it had reported. */
  readonly silent: readonly string[]
}
const isAllIn = ({ unsent, held, atWork, silent }: Awaited): boolean => [unsent, held, atWork, silent].every((names) => names.length === 0)

/** How far a stage has come: whom it waits for, and whether anybody has begun and has reported. */
async function howFar(
  $: EngineInterface,
  { live, helpers, held }: Stand,
  stage: SessionStage,
): Promise<(Awaited & { readonly hasBegun: boolean; readonly hasReport: boolean; readonly unjudged: readonly string[] }) | Outcome> {
  const { chains, unjudged, unreadable } = await lookAtReaders($, live, stage)
  const [shut] = unreadable
  if (shut !== undefined) return endUnreadable(shut)
  const helperOf = new Map(helpers.map((one) => [one.name, one]))
  const waits = chains.filter((chain) => !chain.some((name) => (helperOf.get(name)?.report ?? null) !== null))
  const last = waits.map((chain) => chain.at(-1) ?? '')
  const isAtWork = (name: string): boolean => {
    const helper = helperOf.get(name)
    return helper !== undefined && isUnderWay(helper)
  }
  return {
    unsent: last.filter((name) => !helperOf.has(name) && !held.includes(name)),
    held: last.filter((name) => !helperOf.has(name) && held.includes(name)),
    atWork: last.filter(isAtWork),
    silent: last.filter((name) => helperOf.has(name) && !isAtWork(name)),
    hasBegun: chains.some((chain) => chain.some((name) => helperOf.has(name))),
    hasReport: waits.length < chains.length,
    unjudged,
  }
}

/** The calls that start those of a stage whom nobody has sent out, as the answer that wrote their orders gave them. */
async function callsFor($: EngineInterface, call: Call, { live }: Stand, names: readonly string[]): Promise<readonly string[]> {
  const [{ items }, { git }, { layers }] = await Promise.all([
    readOrders($, live.folder),
    historyOf($, call.place.workspace),
    readSettings($, call),
  ])
  return items.flatMap(({ name, path, text }) => {
    const facts = names.includes(name) ? readFacts(text, name) : null
    if (facts === null) return []
    const { job, item } = facts
    return [giveCall({ name, job, item: item ?? '', path, hasTree: git === 'yes' && getsTree(job), layers })]
  })
}

/** What each open stage but this one still waits for that nobody works on, so that no order and no agent is forgotten. */
async function describeForgotten($: EngineInterface, stand: Stand, but: SessionStage | null): Promise<readonly string[]> {
  const said: string[] = []
  for (const stage of stand.live.session.stages ?? []) {
    if (stage === but || stage.endedAt !== undefined) continue
    const come = await howFar($, stand, stage)
    if ('kind' in come || come.unsent.length + come.silent.length === 0) continue
    const name = nameOf(stage)
    said.push(texts.awaited(name, { ...come, held: [], atWork: [] }), ...(come.hasBegun ? [] : [texts.unneeded(name)]))
  }
  return said
}

// Who reads what

/** The harm that the call names, as an order ends its sentence with it. */
function harmIn({ input }: Call): Pick<ReaderPlan, 'harm'> {
  const { harm } = input as { readonly harm?: string }
  return harm === undefined ? {} : { harm: harm.replace(/[\s.]+$/, '') }
}

async function chooseReaders(
  $: EngineInterface,
  call: Call,
  { lists, stand, target, rest }: Readonly<{ lists: OrderLists; stand: Stand; target: Target; rest: SessionStage | null }>,
): Promise<readonly Reader[] | Outcome> {
  const { live, work, plan, helpers } = stand
  const { stage } = askedIn(call)
  const high = await dataPaths($, call.place.workspace, target.changed)
  const [shut] = high.unreadable
  if (shut !== undefined) return endUnreadable(shut)
  // The part of a review gets its item only once its orders are written.
  const part = 'id' in target.on ? null : { ...blank, ...target.on }
  const asked: ReadersAsked = {
    ...{ ...target, stage, way: live.session.way, kind: live.kind, left: [] },
    ...{ item: stage === 'slice' ? (target.item ?? part) : target.item },
    ...{ isHighByPath: high.items.length > 0, hasRemote: work.remote !== null },
    ...harmIn(call),
  }

  const drafts: (Pick<Reader, 'plan' | 'notes' | 'of'> & { readonly isAnywhere?: boolean })[] = []
  if (rest === null) {
    const { studies } = target
    // Whoever tries the result out as a newcomer has no study of it either.
    const hasStudies = studies.length > 0 && stage !== 'exercise'
    const said = target.commit === null ? readerTexts.results(target) : hasStudies ? readerTexts.studies(studies) : null
    const notes = said === null ? {} : { notes: said }
    drafts.push(...planReaders(asked).map((one) => ({ plan: one, ...notes })))
    if (drafts.length === 0) return ran([whyNobody(asked, stand)])
  } else {
    const { chains } = await lookAtReaders($, live, rest)
    const { items, unreadable } = await findUnread($, live.folder, rest, chains)
    const [unread] = unreadable
    if (unread !== undefined) return endUnreadable(unread)
    const first = chains.filter((chain) => !(rest.further ?? []).some(({ name }) => chain.includes(name)))
    // One more for each reader who left something, on the same job.
    for (const { name: of, job } of helpers) {
      const own = items.filter((one) => one.of === of)
      const left = own.flatMap(({ what }) => itemsIn(what, target.items).map((item) => ({ job: job as Job, what, item })))
      // Of a step, a sentence or a part of a file nothing tells where it lies, so such a reader may read all of it.
      const isAnywhere = left.some(({ item, what }) => item === null && !target.changed.includes(what))
      const index = first.findIndex((chain) => chain.includes(of))
      const [name = ''] = first[index] ?? []
      const order = stand.orders.find((one) => one.name === name)?.text ?? ''
      const { reads = [] } = readFacts(order, name) ?? {}
      const by = isOfLarge(order) ? { leftBy: { index, count: first.length, reads } } : {}
      const orders = own.length === 0 ? [] : planReaders({ ...asked, left, ...by })
      drafts.push(...orders.map((one) => ({ plan: one, notes: readerTexts.left(own), of, isAnywhere })))
    }
    if (drafts.length === 0) return ran([texts.nothingLeft(nameOf(rest))])
  }

  const readers: Reader[] = []
  for (const draft of drafts) {
    const { job, checklists, items } = draft.plan
    const paths = draft.isAnywhere === true ? (draft.plan.reads ?? target.changed) : pathsFor(target, draft.plan, rest !== null)
    const own = [...(plan.items ?? []), ...(part === null ? [] : [part])].filter(({ id }) => items.includes(id))
    const isFace = own.some(({ face }) => face === true)
    const { perspectives } = draft.plan
    const facts = { item: 'id' in target.on ? target.on : { ...blank, ...target.on }, job, work, stage, paths, isFace, perspectives }
    const found = await checklistsOf(lists.rules, { ...facts, ...(checklists === null ? {} : { checklists }) })
    const [missing] = found.unreadable
    if (missing !== undefined) return endUnreadable(missing)
    // Whoever tries the work out needs none. A reader with neither a list nor a question would have nothing to look for.
    if (found.items.length === 0 && job !== 'exercise' && draft.plan.questions.length === 0) continue
    readers.push({ ...draft, paths, isFace, lists: found.items.map((path) => path.replace(/^.*\/|\.md$/g, '')) })
  }
  return readers.length === 0 ? ran([texts.nobody]) : readers
}

export const blank: PlannedItem = { id: '', title: '', paths: [], requirements: [], premises: [] }

/** The items that a report names as unread, each by its id, or `null` alone where it names none. */
function itemsIn(what: string, items: readonly PlannedItem[]): readonly (string | null)[] {
  const found = items.filter(({ id }) => new RegExp(`\\b${id}\\b`).test(what)).map(({ id }) => id)
  return found.length === 0 ? [null] : found
}

/**
 * What this reader reads: what its items changed with the files left to it, or for one who takes all of it every path. In a
 * large work its plan says it, and of what it left all where nothing named there is among it.
 */
function pathsFor(
  { changed, items, pathsOf, isInCommit }: Target,
  { job, items: own, files, reads }: ReaderPlan,
  isRest: boolean,
): readonly string[] {
  // Such a result is read as one.
  if (!isInCommit) return changed
  if (reads !== undefined) {
    const left = isRest ? reads.filter((path) => files.includes(path) || own.some((id) => pathsOf.get(id)?.includes(path) === true)) : []
    return left.length > 0 ? left : reads
  }
  if (!isRest && job !== 'review-intent' && job !== 'exercise') return changed
  if (items.length === 0) return changed
  const theirs = new Set([...own.flatMap((id) => pathsOf.get(id) ?? []), ...files])
  return changed.filter((path) => theirs.has(path))
}

/** What is one reader's own where several have one job, as in a large work and in one of one part, or `null`. */
function partOf({ questions: [only], piece, harm }: ReaderPlan): string | null {
  if (piece !== undefined) return partTexts.piece(piece)
  if (harm !== undefined) return partTexts.harm(harm)
  if (only === 'all') return partTexts.all
  return only === 'joints' || only === 'record' || only === 'path' || only === 'request' ? partTexts[only] : null
}

/** Why a stage has no reader, by what `planReaders` leaves out. */
function whyNobody(asked: ReadersAsked, stand: Stand): string {
  const { stage, way, kind, items } = asked
  if (stage === 'exercise' && way !== 'thorough' && !isTriedOnce(asked)) return texts.noExercise
  const [first] = items
  if (first === undefined) return texts.nothingLanded
  if (stage === 'exercise') return texts.oneUsed(first.id)
  const isRead = stand.readings.some(({ stage: { stage: at, item }, isReread }) => at === 'slice' && item === first.id && !isReread)
  return isRead ? texts.oneRead : texts.oneUnread(first.id, kind === 'review')
}

// The writing

interface Writing {
  readonly lists: OrderLists
  readonly stand: Stand
  readonly target: Target
  /** The open stage these orders belong to, or `null` for a new one. */
  readonly kept: SessionStage | null
  readonly readers: readonly Reader[]
  /** Whether they go out beside the first ones, for what those left. */
  readonly isRest: boolean
}

async function writeStage($: EngineInterface, call: Call, writing: Writing): Promise<Outcome> {
  const { lists, stand, target, kept, readers, isRest } = writing
  const { live, work, plan } = stand
  const { folder, session } = live
  const { stage } = askedIn(call)
  const before = (session.stages ?? []).filter((one) => one.stage === stage)
  const number = kept?.number ?? Math.max(0, ...before.map((one) => one.number)) + 1

  const item = 'id' in target.on ? target.on : await step(steps.noteItem, () => noteItem($, call, stand, { target, kept, number }))
  if ('kind' in item) return item
  const own = { item: item.id, stage, number }

  // The commit of a stage stays while it is read, but for an item whose writer went on before anybody had begun.
  const span = { commit: target.commit, base: target.base, tree: target.tree }
  const next: SessionStage = kept === null ? { ...own, ...span, readers: [] } : { ...kept, ...(isRest ? {} : span) }
  const place = folderOf(call, live, next)
  const isPassed = await step(steps.look, () => hasPassed($, call, writing))
  const said: string[] = []
  const written: { readonly name: string; readonly of?: string }[] = []
  const unopened: { readonly path: string; readonly name: string }[] = []
  for (const { plan: planned, paths, isFace, lists: checklists, notes, of } of readers) {
    // A part of a review had no item yet as its readers were chosen.
    const reader = stage === 'slice' ? { ...planned, items: [item.id] } : planned
    const { job, items, flows, files } = reader
    // What an earlier reader left stands in the notes, whoever changed it.
    const asked = isRest ? { ...reader, files: [] } : reader
    const found = await step(steps.writeOrder, () => nextName($, folder, item.id, job))
    if (found.kind === 'unreadable') return endUnreadable(found.file)
    const { name } = found
    // Whoever tries the work out as a newcomer is told nothing of what others found.
    const isTold = job !== 'exercise' && job !== 'proof'
    const soFar = isTold ? await step(steps.writeOrder, () => writeSoFar($, call, live, stand, { stage: next, place, reader: name, replaces: target.replaces, isRest })) : null
    if (soFar !== null && typeof soFar !== 'string') return soFar
    const last = [notes ?? '', soFar === null ? '' : soFarTexts.named(soFar)].filter((one) => one !== '').join('\n\n')
    const tree = next.tree === null ? target.writersTree : `${place}/tree`
    const reading: ReadingFacts = { stage, number, commit: next.commit, folder: place, tree, paths, reader: asked, isPassed }
    const outcome = await writeBrief(
      $,
      call,
      {
        ...{ kind: 'read', told: [], held: live.work, job, work, requirements: plan.requirements ?? [], earlier: null },
        ...{ handedOn: [], name, isFace, begins: next.base },
        facts: {
          ...{ item, job, session, folder, scope: call, reading, isPlanSession: false },
          input: last === '' ? {} : { notes: last },
          history: once(() => historyOf($, call.place.workspace)),
          orders: once(() => readOrders($, folder)),
        },
      },
      { ...lists, refusals: [] },
    ).catch((error: unknown) => {
      if (error instanceof PartShut) return endUnreadable(error.file)
      throw error
    })
    if (outcome.kind !== 'ran') return outcome
    // The order says it to the reader, and only whoever gives the orders can do something about it.
    const opened = typeOf(job) === 'reviewer' ? await step(steps.look, () => findOpened($, folder, paths)) : []
    unopened.push(...opened.filter(({ pages }) => pages.length === 0).map(({ path }) => ({ path, name })))
    written.push({ name, ...(of === undefined ? {} : { of }) })
    said.push(texts.reader({ name, type: typeOf(job), job }, { checklists, items, flows, files }, partOf(planned)), outcome.text)
  }

  const names = written.map(({ name }) => name)
  const further = written.flatMap(({ name, of }) => (of === undefined ? [] : [{ name, of }]))
  const noted: SessionStage = {
    ...{ ...next, readers: isRest ? [...next.readers, ...names] : names },
    ...(further.length === 0 ? {} : { further: [...(next.further ?? []), ...further] }),
  }
  const unwritten = endUnwritten(await step(steps.noteStage, () => noteStage($, call, stand, noted)))
  if (unwritten !== null) return unwritten
  // Those of the call before go last, so that the stage has orders at every moment, and with them what one left that broke off.
  const left = await step(steps.clear, () => clearOrders($, call, live.folder, own, noted.readers))
  if (left !== null) return left
  const why = isRest ? null : await step(steps.freeze, () => makeCopy($, call, noted, { target, kept, own: place }))
  if (why !== null) return failed(why)
  return ran([
    texts.written(nameOf(noted), readers.length),
    kept === null || isRest ? null : texts.takenBack,
    target.ahead.length === 0 ? null : texts.ahead(target.ahead),
    target.brought === undefined || !readers.some(({ plan: { reads } }) => reads !== undefined) ? null : texts.brought(target.brought),
    ...said,
    unopened.length === 0
      ? null
      : texts.unopened(
          [...new Set(unopened.map(({ path }) => path))],
          [...new Set(unopened.map(({ name }) => name))],
          names.filter((name) => jobOf(item.id, name) === 'review-proof'),
        ),
    // In a work that only reads, and in one the coordinator built itself, these are the first agents.
    await nameEnd($, call),
  ])
}

/**
 * Whether the project's gate is known to have passed on the commit that is read. What a writer has not landed has its own checks
 * alone. What an earlier reader left is read at the commit of that time, of which only the orders of then say it.
 */
async function hasPassed($: EngineInterface, call: Call, { stand, target, kept, isRest }: Writing): Promise<boolean> {
  const { live, orders } = stand
  const { commit, checks } = target
  if (isRest) return orders.some(({ name, text }) => kept?.readers.includes(name) === true && text.includes(readerTexts.gatePassed))
  if (commit === null || checks !== undefined) return false
  return (await gateStand($, call, { folder: live.folder, kind: live.kind, commit })).kind === 'passed'
}

/** A commit by its whole name, of which nine digits name it as well. */
const wholeHash = /\b([0-9a-f]{9})[0-9a-f]{31,}\b/g

/** A text on one line, cut where it is long. */
function inShort(text: string, most: number): string {
  const line = asOneLine(text)
  return line.length <= most ? line : `${line.slice(0, most).trimEnd()}…`
}

/**
 * Writes what was found and decided so far as one page for this reader, a line for each, and gives its path, or `null` where
 * there is nothing to say. An item has what was found on it or given to it, and what is read over all of the session has
 * what was found since that began or stands open. What was mended is left out, since the copy its readers have no longer holds it.
 * In a review that copy is the author's own commit, where each such fault still stands, so there it is told. Whoever reads what another one left, by `isRest`, has a copy made before that and is told of it. A part that took the place
 * of others, which `replaces` names before the plan does, has what was found on those too. Of two readers of one part
 * neither is told what the other found. For whoever reads a fix, `asked` are the ids of the findings they are asked about and `commits` what is new to them of it: the page
 * calls nothing closed by these, since a finding of somebody else's can be the same matter.
 */
export async function writeSoFar(
  $: EngineInterface,
  call: Call,
  { folder, session, kind }: Live,
  { ledger, helpers, orders, plan }: Pick<Readings, 'ledger' | 'helpers' | 'orders' | 'plan'>,
  { stage, place, reader, asked = [], commits = [], replaces = [], isRest = false }: {
    readonly stage: SessionStage
    readonly place: string
    readonly reader: string
    readonly asked?: readonly string[]
    readonly commits?: readonly string[]
    readonly replaces?: readonly string[]
    readonly isRest?: boolean
  },
): Promise<string | null | Extract<Outcome, { kind: 'failed' }>> {
  const filed = await readLines($, rulingsFile(folder), asRuling)
  const [shut] = filed.unreadable
  if (shut !== undefined) return { kind: 'failed', text: nameFile(shut) }
  const isFinal = stage.stage === 'final'
  const item = plan.items?.find(({ id }) => id === stage.item)
  const isOverAll = stage.stage !== 'slice' && (item === undefined || isStage(item))
  const itemOf = new Map(helpers.map((one) => [one.name, one.item]))
  const gone = (plan.items ?? []).filter(({ dropped }) => dropped === texts.partOf(stage.item)).map(({ id }) => id)
  const parts: readonly (string | null | undefined)[] = [stage.item, ...replaces, ...gone]
  const own = lineOf(orders, reader)
  const others = stage.stage === 'slice' ? stage.readers.filter((name) => !own.includes(name)) : []
  const isOthers = (name: string): boolean => lineOf(orders, name).some((one) => others.includes(one))
  const closes = new Map(ledger.flatMap((line) => (line.event === 'close' ? [[line.id, line] as const] : [])))
  const isByFix = (id: string): boolean =>
    commitsIn(closes.get(id)?.evidence ?? '').some((named) => commits.some((one) => one.startsWith(named)))
  const isMended = (id: string): boolean => closes.get(id)?.how === 'fixed'
  const isMendedOut = kind !== 'review' && !isRest
  // One that was put to the person is a question from then on.
  const found = new Set(ledger.flatMap((line) => (line.event === 'open' && line.kind === 'finding' ? [line.id] : [])))
  const findings = openEntries(ledger.filter(({ event }) => event !== 'close')).filter(({ id, at, from = '', item: given }) => {
    const [name = ''] = from.split(' ')
    if (!found.has(id) || isOthers(name)) return false
    if (isMendedOut && isMended(id) && !isByFix(id)) return false
    if (isOverAll) return isFinal || !closes.has(id) || Date.parse(at) >= Date.parse(session.start)
    return given === stage.item || parts.includes(itemOf.get(name))
  })
  // Of a repair each finder is asked about its own.
  const isFirst = stage.stage === 'slice' && asked.length === 0
  const stateOf = (entry: LedgerEntry): string => {
    const { id, holder, ruling, item: given = null } = entry
    if (asked.includes(id)) return soFarTexts.asked
    const close = closes.get(id)
    if (isMended(id) && isByFix(id)) return soFarTexts.byThisFix
    if (close !== undefined) return soFarTexts.closed(close.how, inShort(close.evidence.replace(wholeHash, '$1'), 120))
    if (isLetStand(entry)) return holder === nobody ? soFarTexts.outside : soFarTexts.letStand(ruling)
    if (holder === 'person') return soFarTexts.withPerson
    // The landing closes it as fixed once the part was read, so whoever reads the part first says where that is not so.
    return isFirst && given === stage.item ? soFarTexts.openHere(id) : soFarTexts.open(given)
  }
  const lines = findings.map((entry) => soFarTexts.finding(entry.id, entry.class ?? null, inShort(entry.text, 200), stateOf(entry)))
  const rulings = standingRulings(filed.items)
    .filter(({ ruling }) => isFinal || ruling.reach === 'work' || ruling.session === session.name)
    .map(({ ruling: { number, question, answer, note } }) =>
      readerTexts.ruling(number, question === null ? null : inShort(question, 160), asOneLine(answer), note === null ? null : asOneLine(note)),
    )
  if (lines.length + rulings.length === 0) return null
  const listOf = (heading: string, all: readonly string[]): readonly string[] =>
    all.length === 0 ? [] : [`${heading}\n\n${all.map((one) => `- ${one}`).join('\n')}`]
  const page = [soFarTexts.heading, soFarTexts.cut(isMendedOut), ...listOf(soFarTexts.findings, lines), ...listOf(soFarTexts.rulings, rulings)]
  const path = `${place}/so-far-${reader}.md`
  return endUnwritten(await writeText($, call, path, `${page.join('\n\n')}\n`)) ?? path
}

/**
 * The item of a stage: the one it has, one that a call left which broke off, or a new one. A part of a review that is read
 * anew keeps the item it had, so that the plan holds each part once.
 */
async function noteItem(
  $: EngineInterface,
  call: Call,
  { live, work, plan }: Stand,
  { target: { on, replaces }, kept, number }: { readonly target: Target; readonly kept: SessionStage | null; readonly number: number },
): Promise<PlannedItem | Outcome> {
  const { stage } = askedIn(call)
  const used = work.sessions.flatMap(({ stages = [] }) => stages.map(({ item }) => item))
  // The item for the last run of the earlier proofs bears the stage `final` too, and by its title it is none of these.
  const isFree = ({ id: own, title }: PlannedItem): boolean =>
    stage === 'slice' ? replaces.includes(own) : !used.includes(own) && title === nameOf({ stage, number })
  const id = kept?.item ?? plan.items?.find((one) => one.stage === stage && one.dropped === undefined && isFree(one))?.id
  const made: { item: PlannedItem | null } = { item: null }
  const written = await changeJson($, call, planFile(live.folder), asPlan, (old) => {
    const items = old?.items ?? []
    const highest = Math.max(0, ...items.map((one) => Number(one.id.slice(1))))
    // In a review its requirements were placed on the part since it was first read.
    const requirements = [...new Set(items.filter((one) => one.id === id || replaces.includes(one.id)).flatMap((one) => one.requirements))]
    const item = { ...blank, ...on, requirements, id: id ?? `S${String(highest + 1)}`, title: nameOf({ stage, number }), stage }
    made.item = item
    const fresh: Plan = { format: 1, sessions: [] }
    // Two parts that became one stand once.
    const without = (one: PlannedItem): PlannedItem => (replaces.includes(one.id) ? { ...one, requirements: [], dropped: texts.partOf(item.id) } : one)
    return { ...(old ?? fresh), items: id === undefined ? [...items, item] : items.map((one) => (one.id === id ? item : without(one))) }
  })
  return endUnwritten(written) ?? made.item ?? failed(texts.noSession)
}

function noteStage($: EngineInterface, call: Call, { live }: Stand, next: SessionStage): Promise<Written> {
  const isIt = (one: SessionStage): boolean => one.stage === next.stage && one.number === next.number
  const withIt = (stages: readonly SessionStage[]): readonly SessionStage[] =>
    stages.some(isIt) ? stages.map((one) => (isIt(one) ? next : one)) : [...stages, next]
  return changeJson($, call, workFile(live.folder), asWork, (old) =>
    old === null
      ? null
      : {
          sessions: old.sessions.map((one) =>
            one.name === live.session.name ? { ...one, stages: withIt(one.stages ?? []) } : one,
          ),
        },
  )
}

/** Makes what is read, or brings it to where the work stands by now. It gives why that did not work, or `null`. */
async function makeCopy(
  $: EngineInterface,
  call: Call,
  stage: SessionStage,
  { target, kept, own }: { readonly target: Target; readonly kept: SessionStage | null; readonly own: string },
): Promise<string | null> {
  if (kept !== null && stage.commit === null) {
    // The files of the result may have changed since, and no copy that stands is written again.
    const [shut] = await removeFolder($, `${own}/tree`)
    if (shut !== undefined) return nameFile(shut)
  }
  if (kept !== null && stage.commit !== null) {
    // These two are written once, for the commit of that moment and the files of that part.
    for (const file of ['change.diff', 'messages.txt']) {
      const unwritten = endUnwritten(await removeFile($, call, `${own}/${file}`))
      if (unwritten !== null) return unwritten.text
    }
    const why = stage.tree === 'worktree' ? await moveTree($, call, own, stage.commit) : null
    if (why !== null) return why
  }
  const frozen = await freeze($, call, stage, { paths: target.only, results: target.results })
  return 'kind' in frozen ? frozen.text : null
}
