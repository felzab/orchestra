// What has to be read before a session ends, and what nobody read.
import type { EngineInterface } from 'claude-code'
import {
  begunAt,
  findGap,
  findStage,
  type Gap,
  type Group,
  groupFindings,
  isReadBy,
  isReadByNone,
  lastRepair,
  type Ordered,
  type Reading,
  repairOf,
  replacedBy,
  sortEntries,
  toMend,
} from '../core/covered.ts'
import { goesIntoGit, isDeclared } from '../core/declared.ts'
import { asOneLine } from '../core/order.ts'
import { briefFile } from '../core/paths.ts'
import { isPlanPoint } from '../core/plan-reading.ts'
import { isForFinding, isOneOfOnePart, isStage, partsOf, planReaders, type ReadersAsked } from '../core/readers.ts'
import { isFinding, isForPerson } from '../core/questions.ts'
import { hasNothingLeft, isOfSession } from '../core/ready.ts'
import { type Helper, isOfKind, type LedgerEntry, openEntries, type Plan, type PlannedItem, type SessionStage, type Stage } from '../core/records.ts'
import { isSavingsProposal } from '../core/savings.ts'
import type { EndFacts, EndPart, Scope } from '../core/types.ts'
import { changedPaths } from '../io/changed-count.ts'
import { settingsPath } from '../io/config.ts'
import { spanOf } from '../io/frozen-copy.ts'
import { ask, commitAt, isIn } from '../io/git.ts'
import { whyNoFinal } from '../io/last-reading.ts'
import { chainOf, enter } from '../io/ledger.ts'
import {
  FileShut,
  findRanges,
  findResults,
  isOfRange,
  neededFor,
  partsAround,
  rangeOf,
  readRange,
  readsOf,
  readStand,
  type Stand,
} from '../io/readings.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { nameFile } from '../io/work.ts'
import { askAboutReading, coveredTexts as texts } from '../text/covered.ts'
import { countLastReaders, sayEnough } from './end-final.ts'
import { letStand, placeOf } from './fix-rounds.ts'
import { gateStand } from './gate-stand.ts'
import { readMade } from './land-direct.ts'
import { broughtBy, findUnreadItems, isAskedSince, isPassed, landedHere, lastUnread, mayBeUnread, type Missing, movedSince } from './landing-reading.ts'
import { allUnread } from './review-end.ts'
import { isStanding, landingsIn, undosIn } from './undo-parts.ts'

export function reviewParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutReading, ask: (facts) => askReview($, facts) }]
}

/** Behind a recorded end nobody can read or mend any more, so then it keeps nothing open. */
async function askReview($: EngineInterface, { call, folder, session }: EndFacts): Promise<string | null> {
  if (session.end !== null) return null
  try {
    const stand = await letStand($, call, await readStand($, folder))
    const whys = [...(await whysOfReading($, call, stand)), ...(await whysOfFindings($, call, stand))]
    // What is small waits until nothing of weight is left to be read or mended, so that a repair takes in all of it.
    if (whys.length === 0) whys.push(...(await whysOfSmall($, call, stand)))
    if (whys.length > 0 && (await whysOfFindings($, call, stand)).length === 0) whys.push(...sayEnough(stand))
    // A repair makes a commit of its own, so the project's check is asked for once all else is done.
    if (whys.length === 0) whys.push(...(await whysOfGate($, call, stand)))
    return whys.length === 0 ? null : texts.stays(session.name, whys)
  } catch (error) {
    if (error instanceof FileShut) return texts.stays(session.name, [nameFile(error.file)])
    throw error
  }
}

/**
 * Whether something is still to be read or mended before the session ends, for the question about the agents that run. It
 * writes nothing, where `askReview` notes in which repair each finding is mended. The project's own check is not asked for:
 * it comes last, and holds up nobody who wants to end now.
 */
export async function isReviewLeft($: EngineInterface, { call, folder, session }: EndFacts): Promise<boolean> {
  if (session.end !== null) return false
  try {
    const stand = await readStand($, folder)
    const whys = [...(await whysOfReading($, call, stand)), ...(await whysOfFindings($, call, stand))]
    const { mend, unweighed, unasked } = smallOf(stand)
    return whys.length + mend.length + unweighed.length + unasked.length > 0
  } catch (error) {
    if (error instanceof FileShut) return true
    throw error
  }
}

async function whysOfReading($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly string[]> {
  const isReview = stand.work.kind === 'review'
  const { gaps, outside } = await findUnread($, scope, stand)
  const asked = gaps.filter(({ isLetThrough }) => isLetThrough !== true)
  // The whole of a range is read once its last part was, and a part that is read anew can end the range at another commit.
  const parts = isReview ? asked.filter(({ gap }) => gap !== null && gap.item !== null) : []
  return [
    ...(parts.length > 0 ? parts : asked).map(({ gap, by }) => (gap === null ? texts.noPart : texts.gap(gap, { by, isReview }))),
    ...(outside.length === 0 ? [] : [texts.outside(outside)]),
  ]
}

async function whysOfFindings($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly string[]> {
  // In a review the findings are the result, and all that is written repairs one of them.
  const isReview = stand.work.kind === 'review'
  const open = toMend(stand).filter((entry) => entry.class === 'important').map(({ id }) => id)
  const isFixer = ({ job, type }: Helper): boolean => job === 'fix' || (isReview && type === 'orchestra:writer')
  const fixers = stand.helpers.filter(isFixer).map(({ name }) => name)
  const unlanded = fixers.length === 0 ? [] : await unlandedWork($, scope, stand.work.name)
  const left = unlanded.filter(({ agent, commit }) => commit !== null && fixers.includes(agent)).map(({ agent }) => agent)
  return [
    ...(open.length === 0 ? [] : [texts.openAtEnd(open)]),
    ...(left.length === 0 ? [] : [texts.notLanded(left)]),
  ]
}

/** What is left open of what is not important, by what has to be done with it before the end. */
interface Small {
  /** What is mended together. */
  readonly mend: readonly LedgerEntry[]
  /** In which of the repairs before the end that is, from 1 to `lastRepair`. */
  readonly repair: number
  /** Those of them that the ledger does not hold as mended in this one yet. */
  readonly unnoted: readonly string[]
  /** What an agent met beside the last one, and nobody has weighed. */
  readonly unweighed: readonly string[]
  /** What is to be put to the person and was not. */
  readonly unasked: readonly string[]
}

/**
 * The findings that are not important and still open, by `toMend`.
 *
 * All of them are mended together, and what the reading of that repair brings in the next one. Where some still wait for an
 * earlier one, that is the one which is due, since what is new with them was read by nobody yet. The last is read by nobody, so
 * only its writer can bring more. That stays, and the handback names it. So does what a review found and the person did not
 * choose. What nobody has weighed may matter, so it does not stay unseen. With `only` the repair mends these alone, and what
 * else is open, as for the person's word, says nothing of its number.
 */
function smallOf(stand: Stand, only?: readonly string[]): Small {
  const { work, entries } = stand
  const waiting = work.kind === 'review' ? [] : sortEntries(entries).waiting.filter((entry) => !isSavingsProposal(entry))
  const open = toMend(stand).filter((entry) => entry.class !== 'important')
  const repairs = repairsFor(stand, open)
  const isBeside = (entry: LedgerEntry): boolean => entry.stage === undefined && entry.from !== undefined
  const numberOf = (entry: LedgerEntry): number => repairs.get(entry)?.repair ?? 1
  const stays = open.filter((entry) => numberOf(entry) > lastRepair && isBeside(entry))
  const mend = open.filter((entry) => !stays.includes(entry))
  const repair = Math.min(lastRepair, ...mend.filter(({ id }) => only?.includes(id) !== false).map(numberOf))
  return {
    mend,
    repair,
    unnoted: mend.filter((entry) => repairs.get(entry)?.isNoted !== true || numberOf(entry) !== repair).map(({ id }) => id),
    unweighed: stays.filter((entry) => entry.class === undefined).map(({ id }) => id),
    // It has a note once somebody tried to put it. The person's silence then holds no end. An important one is named by
    // itself, but for one on the requirements, which nobody can mend.
    unasked: waiting.filter((entry) => (entry.class !== 'important' || isPlanPoint(entry)) && isForPerson(entry) && isFinding(entry) && entry.askedAt === undefined && entry.note === undefined).map(({ id }) => id),
  }
}

/** In which repair a finding is mended, and whether the ledger says so. */
interface Numbered {
  readonly repair: number
  readonly isNoted: boolean
}

/**
 * The number of the repair each of these is mended in, where what came after the last one has a higher number than that. The
 * ledger holds each repair that was named, so that the count outlasts a restart. It goes on whatever important is mended in
 * between, and begins anew once all was read anew. What the coordinator opened itself, as a change that the person asks for,
 * came of no reading, so its first repair is one that is read.
 */
function repairsFor(stand: Stand, open: readonly LedgerEntry[]): ReadonlyMap<LedgerEntry, Numbered> {
  const { ledger, readings } = stand
  const since = readAt(stand)
  const named = ledger.flatMap((line) => (line.event === 'change' && line.repair !== undefined && Date.parse(line.at) >= since ? [{ id: line.id, repair: line.repair, at: Date.parse(line.at) }] : []))
  const nextAfter = (time: number): number => 1 + (named.findLast(({ at }) => at < time)?.repair ?? 0)
  return new Map(
    open.map((entry): [LedgerEntry, Numbered] => {
      const { id, from } = entry
      const own = named.findLast((one) => one.id === id)
      // Whoever read the repair says that it does not mend it.
      const calledOpen = Math.max(0, ...readings.flatMap((one) => (one.isReread && one.open.includes(id) ? [Date.parse(one.at)] : [])))
      if (own !== undefined && own.at >= calledOpen) return [entry, { repair: own.repair, isNoted: true }]
      if (calledOpen > 0) return [entry, { repair: nextAfter(calledOpen), isNoted: false }]
      const isAgain = chainOf(ledger, id).length > 1
      if (from !== undefined && !isAgain) return [entry, { repair: nextAfter(beganFor(stand, from)), isNoted: false }]
      const isOfNone = !isAgain && replacedBy(ledger, entry).length === 0
      const beside = named.length > 0 ? repairOf(stand, entry) : null
      return [entry, { repair: isOfNone ? 1 : (beside ?? nextAfter(Date.parse(entry.at))), isNoted: false }]
    }),
  )
}

/**
 * The number of the repair that mends the findings of `mended`, for whoever has something small mended before `end` named
 * it, and what is small and open. None behind a file that cannot be read, so that a reader is asked.
 */
export async function repairDue($: EngineInterface, folder: string, mended: readonly string[]): Promise<Pick<Small, 'repair'> & { readonly ids: readonly string[] }> {
  try {
    const { mend, repair } = smallOf(await readStand($, folder), mended)
    return { ids: mend.map(({ id }) => id), repair }
  } catch (error) {
    if (error instanceof FileShut) return { ids: [], repair: 1 }
    throw error
  }
}

/** Notes with each of them the repair it is named for, by which the next one is counted and the landing asks for no reader. */
async function noteRepair($: EngineInterface, scope: Scope, { work }: Stand, { unnoted, repair }: Small): Promise<void> {
  const change = unnoted.map((id) => ({ id, fields: { repair } }))
  if (change.length > 0 && (await enter($, scope, { change }, work.name))?.kind !== 'entered') throw new Error('the repair could not be noted')
}

/** When the round began in which an agent met a finding, 0 where nothing is known of it. */
function beganFor({ helpers, log }: Stand, from: string): number {
  const [name = '', round = ''] = from.split(' ')
  const helper = helpers.find((one) => one.name === name)
  return helper === undefined ? 0 : begunAt(log, helper, Number(round))
}

/**
 * When all of the session was built and read last, but for repairs, or 0. The part of a work that has only one is read by
 * itself, and once more only where a repair is.
 */
function readAt(stand: Stand): number {
  const { plan, session, log, readings, helpers } = stand
  const itemOf = (id: string | null): PlannedItem | undefined => plan.items?.find((one) => one.id === id && !isStage(one) && !isForFinding(one, plan))
  const landings = landingsIn(log)
  const undos = undosIn(log)
  const isBuild = ({ agent }: { readonly agent: string | null }): boolean => helpers.some(({ name, job }) => name === agent && job === 'build')
  const isFirst = (one: (typeof landings)[number]): boolean => landings.find((other) => other.item === one.item && isStanding(undos, other.commit)) === one
  const built = landedHere(stand).filter((one) => itemOf(one.item) !== undefined && (landings.some((other) => other.commit === one.commit && isFirst(other)) || isBuild(one)))
  const whole = readings.filter((one) => !one.isReread && session.stages?.includes(one.stage) === true)
  const overAll = whole.filter(({ stage }) => isOverAll(stand, stage))
  const firstOf = ({ stage, item }: SessionStage): SessionStage | undefined => whole.find((one) => one.stage.stage === stage && one.stage.item === item)?.stage
  const all = overAll.length > 0 ? overAll : whole.filter(({ stage }) => itemOf(stage.item) !== undefined && firstOf(stage) === stage)
  const times = [
    ...all.map(({ name, round }) => log.find((line) => isOfKind(line, 'judged') && line.agent === name && line.round >= round)?.at),
    ...built.map(({ commit }) => log.find((line) => isOfKind(line, 'landed') && line.commit === commit)?.at),
  ]
  return Math.max(0, ...times.flatMap((at) => (at === undefined ? [] : [Date.parse(at)])))
}

/** The repair that is due now of what is small, in the groups it goes out in. */
async function nameRepair($: EngineInterface, scope: Scope, stand: Stand, small: Small): Promise<readonly Group[]> {
  await noteRepair($, scope, stand, small)
  const placed = await Promise.all(small.mend.map(async (entry) => ({ entry, path: await placeOf($, stand, entry) })))
  const groups = groupFindings(placed, { plan: stand.plan, sessions: stand.work.sessions, session: stand.session })
  if (small.repair >= lastRepair) return groups.map((group) => ({ ...group, isLast: true as const }))
  // What nobody has weighed may matter, so its repair is read.
  const isWeighed = groups.every(({ unweighed = [] }) => unweighed.length === 0)
  const isShort = isWeighed && (await mayBeUnread($, scope, stand))
  return isShort ? groups.map((group) => ({ ...group, isOwnUnread: true as const })) : groups
}

async function whysOfSmall($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly string[]> {
  const small = smallOf(stand)
  const { unweighed, unasked } = small
  const groups = await nameRepair($, scope, stand, small)
  return [
    ...(groups.length === 0 ? [] : [texts.together(groups, stand.session.way !== 'quick', stand.work.kind === 'build' && stand.session.branch !== null)]),
    ...(unweighed.length === 0 ? [] : [texts.weigh(unweighed)]),
    ...(unasked.length === 0 ? [] : [texts.unasked(unasked)]),
  ]
}

/**
 * What is left to be mended together, once every part of the session has landed and all of it was read, for the line at a
 * turn's end. What the person holds waits for their word and is nobody's to mend until then, though `end` still asks for it.
 * None behind a file that cannot be read, which `status` names.
 */
export async function findTogether($: EngineInterface, scope: Scope, folder: string): Promise<readonly Group[]> {
  try {
    const stand = await letStand($, scope, await readStand($, folder))
    const { work, plan, session } = stand
    const isLeft = (one: PlannedItem): boolean =>
      one.landed === undefined && goesIntoGit(one) && isOfSession(plan, one, session.name) && !hasNothingLeft(one, plan, [session.name])
    const small = smallOf({ ...stand, entries: stand.entries.filter(({ holder }) => holder !== 'person') })
    if (work.kind !== 'build' || session.branch === null || partsOf(plan, work.kind).some(isLeft) || small.mend.length === 0) return []
    const whys = [...(await whysOfReading($, scope, stand)), ...(await whysOfFindings($, scope, stand))]
    return whys.length > 0 ? [] : await nameRepair($, scope, stand, small)
  } catch (error) {
    if (error instanceof FileShut) return []
    throw error
  }
}

export async function whysOfGate($: EngineInterface, scope: Scope, { folder, work, session }: Pick<Stand, 'folder' | 'work' | 'session'>): Promise<readonly string[]> {
  if (work.kind !== 'build' || session.branch === null) return []
  const commit = await commitAt($, scope.place.workspace, `refs/heads/${session.branch}`)
  const stand = commit === null ? null : await gateStand($, scope, { folder, kind: work.kind, commit })
  switch (stand?.kind) {
    case 'failed':
      return [texts.gateFailed(stand.command, stand.exitCode)]
    case 'due':
      return [texts.gateDue(stand.commands)]
    case 'unsure':
      return [texts.gateUnsure(stand.told)]
    default:
      return []
  }
}

/** What nobody read. `outside` are the files that belong to no item, and `passed` those the person let through. */
interface Unread {
  readonly gaps: readonly Missing[]
  readonly outside: readonly string[]
  readonly passed: readonly string[]
  /** Whether a result in no commit was changed by a last repair that nobody has read since. */
  readonly isLastUnread?: boolean
}

/** What of the session its level asks to be read and nobody read. */
async function findUnread($: EngineInterface, scope: Scope, stand: Stand): Promise<Unread> {
  const { work, session, plan } = stand
  if (session.way === 'quick' || work.kind === 'plan') return { gaps: [], outside: [], passed: [] }
  if (work.kind === 'review') {
    const parts = await findUnreadParts($, scope, stand)
    return { gaps: [...parts.missing, ...(await findUnreadItems($, scope, stand)), ...parts.stages], outside: [], passed: [] }
  }
  const parts = partsOf(plan, work.kind)
  // A part of a review that went on to repairs is none of the work, and a repair can stand on it all the same.
  const hasFiles = plan.items?.some(({ dropped, paths }) => dropped === undefined && paths.length > 0) === true
  if (work.kind !== 'build' || session.branch === null || !hasFiles) {
    const { missing, isLastUnread } = await findUnreadResults($, scope, stand)
    return { gaps: missing, outside: [], passed: [], isLastUnread }
  }

  const items = await findUnreadItems($, scope, stand)
  const landed = landedHere(stand).map(({ item }) => item)
  const own = parts.filter(({ id }) => landed.includes(id))
  const { missing, read } = await findUnreadStages(stand, {
    ...{ items: own, outside: [], changed: [], isInCommit: true },
    isOnePart: parts.some((one) => isOneOfOnePart(plan, one, work.kind)),
    isHeld: async (stage) => {
      for (const item of own) if (!(await isHeldBy($, scope, stand, item, stage.commit))) return false
      return true
    },
  })
  const { beganAt } = session
  // A review that went on to repairs was read as a whole before the session began its branch.
  const isBefore = read !== null && read.commit !== null && beganAt !== undefined && !(await isIn($, scope.place.workspace, beganAt, read.commit, 'no'))
  const since = isBefore ? beganAt : (read?.commit ?? beganAt)
  const tip = await commitAt($, scope.place.workspace, `refs/heads/${session.branch}`)
  // Once the branch was merged and went nobody can be sent to read there. Whoever reads the whole reads these files too.
  const isAsked = since !== undefined && tip !== null && !missing.some(({ gap }) => gap?.kind !== 'changed' && gap?.stage === 'whole')
  const { outside, passed } = isAsked ? await findOutside($, scope, stand, since, tip) : { outside: [], passed: [] }
  return { gaps: [...items, ...missing], outside, passed }
}

/** Whether whoever read this commit had before them what brought the item into the session. */
export async function isHeldBy(
  $: EngineInterface,
  { place }: Scope,
  stand: Parameters<typeof broughtBy>[0],
  item: PlannedItem,
  commit: string | null,
): Promise<boolean> {
  const first = broughtBy(stand, item)
  return first === null || (commit !== null && (await isIn($, place.workspace, first.commit, commit, 'no')))
}

/**
 * The newest stages over all of the session that `end` would not count, since a part came in behind what their readers had or
 * is still to be built. The count of the agents to come has others in their place. A result in no commit goes by its files,
 * which are looked at only at the end.
 */
export async function findOutdated(
  $: EngineInterface,
  scope: Scope,
  { work: { kind }, plan, ...stand }: Pick<Stand, 'work' | 'session' | 'helpers' | 'log'> & { readonly plan: Plan | null },
): Promise<readonly SessionStage[]> {
  const { session } = stand
  if (plan === null || kind !== 'build' || session.branch === null) return []
  const newest = (['whole', 'exercise', 'final'] as const).flatMap(
    (stage) => session.stages?.findLast((one) => one.stage === stage && isOverAll({ session, plan }, one)) ?? [],
  )
  if (newest.length === 0) return []
  const parts = partsOf(plan, kind)
  const isToBuild = (one: PlannedItem): boolean =>
    one.landed === undefined && goesIntoGit(one) && isOfSession(plan, one, session.name) && !isForFinding(one, plan) && !hasNothingLeft(one, plan, [session.name])
  if (parts.some(isToBuild)) return newest
  const isWhole = await Promise.all(
    newest.map(async ({ commit }) => (await Promise.all(parts.map((item) => isHeldBy($, scope, { ...stand, plan }, item, commit)))).every(Boolean)),
  )
  return newest.filter((_one, index) => isWhole[index] !== true)
}

/** What is read and used together: all that a session built, a range of a review, or a result in no commit. */
interface Together extends Pick<ReadersAsked, 'items' | 'changed' | 'outside' | 'isInCommit' | 'isOnePart'> {
  /** Whether a stage over the session had all of it before it. */
  readonly isHeld: (stage: SessionStage) => Promise<boolean>
}

/** Whether a stage of the session is over all of it. One that is about a single item of the plan is no reading of the session. */
const isOverAll = ({ session, plan }: Pick<Stand, 'session' | 'plan'>, stage: SessionStage): boolean =>
  session.stages?.includes(stage) === true && !plan.items?.some((one) => one.id === stage.item && !isStage(one))

/** The readings of all this together that are missing, and the newest one of the whole. */
async function findUnreadStages(
  stand: Stand,
  { isHeld, ...together }: Together,
): Promise<{ readonly missing: readonly Missing[]; readonly read: SessionStage | null }> {
  const { work, session, ordered, readings } = stand
  const overAll: Ordered[] = []
  for (const one of ordered) if (isOverAll(stand, one.stage) && (await isHeld(one.stage))) overAll.push(one)
  const at = (kind: Stage) => ({ readings, ordered: overAll.filter((one) => one.stage.stage === kind) })
  const asked: ReadersAsked = {
    ...{ way: session.way, kind: work.kind, changedLines: 0, isHighByPath: false, hasRemote: work.remote !== null, left: [] },
    ...{ ...together, stage: 'whole', item: null },
  }
  const needs = planReaders(asked)
  const whole = findStage('whole', needs.map(({ job }) => job), at('whole'))
  const users = planReaders({ ...asked, stage: 'exercise' })
  const used = users.length === 0 ? null : findStage('exercise', [], at('exercise'))
  const gaps = [...(needs.length > 0 && 'gap' in whole ? [whole.gap] : []), ...(used !== null && 'gap' in used ? [used.gap] : [])]
  return { missing: gaps.map((gap) => ({ gap, by: '' })), read: 'read' in whole ? whole.read : null }
}

/** The parts of a review nobody read, and what is missing of each range as a whole. */
async function findUnreadParts(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
): Promise<{ readonly missing: readonly Missing[]; readonly stages: readonly Missing[] }> {
  const { plan, session, ordered, readings, orders } = stand
  const missing: Missing[] = []
  const stages: Missing[] = []
  const ranges = await findRanges($, scope, stand)
  for (const range of ranges) {
    const { changed, outside, isOnePart } = await readRange($, scope, range)
    const span = { range: rangeOf(range) }
    for (const part of range.parts) {
      const paths = changed.filter((path) => part.paths.includes(path))
      const needs = await neededFor($, scope, stand, part, () => spanOf($, scope.place.workspace, { ...range, paths }), isOnePart)
      const missed = findGap({ item: part.id, tips: null, trees: new Map(), isRepair: false, ...needs }, stand)
      const own = { ...span, ...(isOnePart || paths.length === 0 ? {} : { paths }) }
      const isReadOf = (one: Ordered): boolean => one.stage.stage === 'slice' && one.stage.item === part.id && isReadBy(needs.needed, one, readings)
      const read = ordered.findLast(isReadOf)?.stage
      const moved = await movedSince($, scope, stand, { part, cut: read }, range)
      // A part that was cut anew can hold more files than whoever read it was given.
      const given = read === undefined ? [] : readsOf(read, orders)
      const gap = moved.length > 0 || (given.length > 0 && paths.some((path) => !given.includes(path))) ? ({ kind: 'unread', item: part.id, stage: 'slice' } as const) : missed
      if (gap !== null && !missing.some((one) => one.gap?.item === part.id)) missing.push({ gap: { ...gap, span: own }, by: '' })
    }
    const isHeld = async (stage: SessionStage): Promise<boolean> => {
      const { stages: all = [] } = session
      const isCutBefore = ({ id }: PlannedItem): boolean => all.findIndex((one) => one.stage === 'slice' && one.item === id) < all.indexOf(stage)
      if (!range.parts.every(isCutBefore) || !(await isOfRange($, scope.place.workspace, stage, range))) return false
      return outside.length === 0 || (await changedPaths($, scope.place.workspace, stage.commit ?? '', range.commit, outside)).length === 0
    }
    const found = await findUnreadStages(stand, { items: range.parts, changed, outside, isInCommit: true, isOnePart, isHeld })
    stages.push(...found.missing.map(({ gap, by }) => ({ gap: gap === null ? null : { ...gap, span }, by })))
  }
  // What the plan named beforehand and nobody has cut yet, where a range changes it. What repairs the change is no part of it.
  const [newest] = ranges
  const changed = newest === undefined ? [] : (await readRange($, scope, newest)).changed
  const landed = landedHere(stand).map(({ item }) => item)
  for (const item of partsOf(plan, 'review')) {
    const paths = changed.filter((path) => isDeclared(item, path))
    if (newest === undefined || isStage(item) || landed.includes(item.id) || paths.length === 0 || partsAround(stand, item).length > 0) continue
    missing.push({ gap: { kind: 'unread', item: item.id, stage: 'slice', span: { range: rangeOf(newest), paths } }, by: '' })
  }
  return ranges.length === 0 ? { missing: [{ gap: null, by: '' }], stages: [] } : { missing, stages }
}

/** What is missing of the reading of a result that is in no commit, and whether one was changed by a last repair, which needs none. */
async function findUnreadResults($: EngineInterface, scope: Scope, stand: Stand): Promise<{ readonly missing: readonly Missing[]; readonly isLastUnread: boolean }> {
  const { plan, work, folder, readings, helpers, ledger, entries } = stand
  const results = await findResults($, scope, stand)
  // What a reader gets was copied as its order was written, whenever it began.
  const copiedAt = async ({ readers }: SessionStage): Promise<number> =>
    Math.min(...(await Promise.all(readers.map(async (name) => (await $.fs.stat(briefFile(folder, name)).catch(() => null))?.mtimeMs ?? 0))))
  const { missing, read } = await findUnreadStages(stand, {
    ...{ items: results.map(({ item }) => item), changed: [], outside: [], isInCommit: false },
    isOnePart: partsOf(plan, work.kind).some((one) => isOneOfOnePart(plan, one, work.kind)),
    isHeld: async (stage) => {
      const at = await copiedAt(stage)
      return results.every(({ first }) => first <= at)
    },
  })
  if (read === null) return { missing, isLastUnread: false }
  const at = await copiedAt(read)
  // Whoever found a fault reads its repair, which the coordinator asks for by a message of its own. A finding that was given
  // to no item says nothing of which result was mended where several have changed.
  const later = results.filter(({ last }) => last > at)
  const isAbout = (one: Reading, id: string): boolean => one.items.includes(id) || (later.length === 1 && one.items.includes(one.stage.item))
  const isReadSince = (id: string, last: number): boolean =>
    readings.some((one) => one.isReread && Date.parse(one.at) >= last && isAbout(one, id))
  // The last repair of what is small ends with its close, which no commit names here. It is no such repair where something
  // was closed with it that somebody has to read. One that was given to no item can have been mended in any.
  const isLastSince = (id: string, last: number): boolean => {
    const closed = ledger
      .flatMap((line, index) => (line.event === 'close' && line.how === 'fixed' && Date.parse(line.at) >= last ? openEntries(ledger.slice(0, index)).filter((one) => one.id === line.id) : []))
      .filter(({ kind, item }) => kind === 'finding' && (item === undefined || item === id))
    // One that is still open is closed next, as the answer of `end` says then.
    const isDue = entries.some((entry) => entry.kind === 'finding' && entry.item === id && isReadByNone(stand, entry))
    return (isDue || closed.some(({ item }) => item === id)) && closed.every((entry) => isReadByNone(stand, entry))
  }
  const unread = later.filter(({ item, last }) => !isReadSince(item.id, last))
  const changed = unread.filter(({ item, last }) => isAskedSince(stand, item.requirements) || !isLastSince(item.id, last))
  const byOf = (id: string): string => helpers.findLast(({ item }) => item === id)?.name ?? ''
  return {
    missing: [...missing, ...changed.map(({ item: { id } }): Missing => ({ gap: { kind: 'changed', item: id, isInNoCommit: true }, by: byOf(id) }))],
    isLastUnread: changed.length < unread.length,
  }
}

/**
 * The files changed between two commits of the session's branch that no item's landing changed, as those of a commit nobody
 * recorded. `passed` are those of work without an item that the person let land.
 */
export async function findOutside(
  $: EngineInterface,
  scope: Scope,
  { session, log }: Pick<Stand, 'session' | 'log'>,
  since: string,
  commit: string,
): Promise<{ readonly outside: readonly string[]; readonly passed: readonly string[] }> {
  const { workspace } = scope.place
  const landings = landingsIn(log)
  const held = landings.filter(({ item }) => item !== null).flatMap(({ paths }) => paths)
  const undos = undosIn(log)
  const { unrecorded } = await readMade($, scope, { beganAt: since, branch: session.branch ?? '', landings, undos })
  // A merge made by hand, which no landing's check ever saw, is among the commits nobody recorded too.
  const listed = await ask($, workspace, ['log', '-z', '--first-parent', '--merges', '--format=%H', `${since}..${commit}`], 'throws')
  const named = [...landings.map((one) => one.commit), ...undos.map(({ revert }) => revert)]
  const merges = listed.split('\0').filter((id) => id !== '' && !named.includes(id))
  const strays: string[] = []
  for (const id of [...unrecorded.map((one) => one.id), ...merges]) {
    if (await isIn($, workspace, id, commit)) strays.push(...(await changedPaths($, workspace, `${id}^`, id)))
  }
  // Work without an item is held by none, whoever's files it changed.
  const through: string[] = []
  for (const { item, agent, commit: id, paths } of landings) {
    if (item !== null || agent === null || !(await isIn($, workspace, id, commit)) || (await isIn($, workspace, id, since))) continue
    const own = isPassed(log, id, texts.ofNobody(agent)) ? through : strays
    own.push(...paths)
  }
  // The program itself writes the project's settings, on the person's word.
  const settings = settingsPath(scope, 'project').slice(workspace.length + 1)
  const changed = await changedPaths($, workspace, since, commit)
  const outside = changed.filter((path) => path !== settings && (strays.includes(path) || through.includes(path) || !held.includes(path)))
  const passed = outside.filter((path) => through.includes(path) && !strays.includes(path))
  return { outside: outside.filter((path) => !passed.includes(path)), passed }
}

/** The part of the handback on what nobody read, or `null` where all was. */
export async function describeUnread($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const lines = await linesOf($, facts).catch((error: unknown) => {
    if (error instanceof FileShut) return [nameFile(error.file)]
    throw error
  })
  return lines.length === 0 ? null : [`## ${texts.heading}`, '', ...lines.map((line) => `- ${asOneLine(line)}`)].join('\n')
}

async function linesOf($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { call, folder, plan } = facts
  const stand = await readStand($, folder)
  const { gaps, outside, passed, isLastUnread = false } = await findUnread($, call, stand)
  const files = [...outside, ...passed]
  // `end` asks for it before the work ends, unless the person ends it earlier.
  const last = stand.session.way === 'quick' ? null : await lastUnread($, call, stand)
  const isLastMissing = (await whyNoFinal($, call, stand)) === null && (await countLastReaders($, facts)) === 0
  const left = await allUnread($, call, { work: stand.work.name, folder, kind: stand.work.kind, session: stand.session })
  const [shut] = left.unreadable
  if (shut !== undefined) throw new FileShut(shut)
  return [
    ...gaps.map(({ gap }) => sayGap(gap, plan ?? {})),
    ...(isLastMissing ? [texts.notReadAtLast] : []),
    ...(last === 'tested' ? [texts.lastByTests] : last === 'untested' || isLastUnread ? [texts.lastByNobody] : []),
    ...(files.length === 0 ? [] : [texts.outsideNotRead(files)]),
    // A reader names an item it left by its id.
    ...left.items.map(({ what, left }) => texts.notToItsEnd(plan?.items?.find(({ id }) => id === what)?.title ?? what, left)),
  ]
}

function sayGap(gap: Gap | null, { items = [], requirements = [] }: Pick<Plan, 'items' | 'requirements'>): string {
  if (gap === null) return texts.wholeNotRead
  const isUse = gap.kind !== 'changed' && gap.stage === 'exercise'
  if (gap.item === null) return isUse ? texts.wholeNotTried : texts.wholeNotRead
  const title = items.find(({ id }) => id === gap.item)?.title ?? gap.item
  if (gap.kind === 'changed') return gap.ids === undefined ? texts.notReadLast(title) : texts.notReadByFinder(title)
  if ('given' in gap) return texts.notReadSince(title, gap.given.map((id) => requirements.find((one) => one.id === id)?.statement ?? id))
  return isUse ? texts.notTried(title) : texts.notRead(title)
}
