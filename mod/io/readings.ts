// What was read of a work and by whom, from its orders and the reports its readers filed.
import type { EngineInterface } from 'claude-code'
import {
  begunAt,
  findGap,
  type FindingFacts,
  type Gap,
  isAccepted,
  isReadBy,
  type ItemAsked,
  type Ordered,
  type Reading,
  type Readings,
  tipsOf,
} from '../core/covered.ts'
import { isDeclared } from '../core/declared.ts'
import { takeInGroups } from '../core/groups.ts'
import { findOpenSession } from '../core/holder.ts'
import { lineOf, readFacts } from '../core/order.ts'
import {
  agentsFolder,
  amendmentsFile,
  ledgerFolder,
  logFolder,
  planFile,
  reportFile,
  reportsFolder,
  workFile,
} from '../core/paths.ts'
import { hasNothingLeft, isElsewhere } from '../core/ready.ts'
import { comesFromLedger, isOneOfOnePart, isStage, isUsedAlone, partsOf, planReaders, type ReadersAsked } from '../core/readers.ts'
import {
  asAmendment,
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asReport,
  asWork,
  type Helper,
  isOfKind,
  type LedgerLine,
  type LogLine,
  openEntries,
  type Plan,
  type PlannedItem,
  type PlannedRequirement,
  type Session,
  type SessionStage,
  type Work,
} from '../core/records.ts'
import type { Scope, Unreadable } from '../core/types.ts'
import { briefTexts } from '../text/brief.ts'
import { readerTexts } from '../text/review-orders.ts'
import { type Filed, readOrders } from './agents.ts'
import { changedPaths, treeAt } from './changed-count.ts'
import { dataPaths } from './checklists.ts'
import { ask, git, isIn } from './git.ts'
import { reach, readEntries, readJson, readLines } from './store.ts'
import { branchOf } from './tree-record.ts'
import { spanOf } from '../ops/check-order.ts'

/** A file that could not be read, so that nobody takes what stands in it for nothing. */
export class FileShut extends Error {
  readonly file: Unreadable

  constructor(file: Unreadable) {
    super(file.reason)
    this.name = 'FileShut'
    this.file = file
  }
}

/** What a work holds of its readings and its findings. */
export interface Stand extends Readings, FindingFacts {
  /** Each with the ids of the requirements its report gives a verdict on whose words are still those it was asked about. */
  readonly readings: readonly (Reading & { readonly answers: readonly string[] })[]
  readonly folder: string
  readonly work: Work
  readonly session: Session
  readonly plan: Plan
  readonly orders: readonly Filed[]
  readonly log: readonly LogLine[]
  readonly ledger: readonly LedgerLine[]
}

/** Reads it for the open session of the work in this folder, or for its last. It throws `FileShut`. */
export async function readStand($: EngineInterface, folder: string): Promise<Stand> {
  const reports = reportsFolder(folder)
  const [record, plan, agents, orders, log, ledger, filed, amendments] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readOrders($, folder),
    readLines($, logFolder(folder), asLogLine),
    readLines($, ledgerFolder(folder), asLedgerLine),
    reach($, reports, $.fs.list(reports)),
    readLines($, amendmentsFile(folder), asAmendment),
  ])
  const [shut] = [
    ...[record, plan, filed].flatMap((one) => (one.kind === 'unreadable' ? [one.file] : [])),
    ...[...agents.unreadable, ...orders.unreadable, ...ledger.unreadable],
    // A damaged line stays so. A judgement that stood in it is missing, and its report then counts as not accepted.
    ...[...log.unreadable, ...amendments.unreadable].filter(({ cause }) => cause !== 'broken'),
  ]
  if (shut !== undefined) throw new FileShut(shut)
  const work = record.kind === 'found' ? record.value : null
  const session = work === null ? undefined : (findOpenSession(work) ?? work.sessions.at(-1))
  if (work === null || session === undefined) throw new Error('the work has no session')

  const lines = new Map(orders.items.map(({ name }) => [name, lineOf(orders.items, name)]))
  const chainOf = (reader: string): readonly string[] =>
    orders.items.map(({ name }) => name).filter((name) => lines.get(name)?.includes(reader))
  const jobOf = (reader: string): string => {
    const order = orders.items.find(({ name }) => name === reader)
    return (order === undefined ? null : readFacts(order.text, reader)?.job) ?? ''
  }
  /** Whether an amendment gave the requirement other words since then. */
  const isReworded = (id: string, since: number): boolean =>
    amendments.items.some(
      ({ at, changes }) =>
        Date.parse(at) > since && changes.some(({ requirement, planned, built }) => requirement === id && planned !== null && built !== null && built.statement !== planned.statement),
    )
  const names = new Set(filed.kind === 'found' ? filed.value.map(({ name }) => name) : [])
  const readings: Stand['readings'][number][] = []
  const ordered: Ordered[] = []
  for (const stage of work.sessions.flatMap(({ stages = [] }) => stages)) {
    const chains = stage.readers.map((reader) => ({ reader, chain: chainOf(reader) }))
    ordered.push({
      stage,
      readers: chains.map(({ reader, chain }) => ({ reader, job: jobOf(reader), last: chain.at(-1) ?? reader })),
    })
    for (const { reader, chain } of chains) {
      for (const name of chain) {
        const helper = agents.items.find(({ value }) => value.name === name)?.value
        const rounds = helper?.rounds ?? 1
        for (let round = 1; round <= rounds; round += 1) {
          if (!names.has(`${name}.${String(round)}.json`) || !isAccepted(name, round, log.items)) continue
          const report = await readJson($, reportFile(folder, name, round), asReport)
          if (report.kind === 'unreadable') throw new FileShut(report.file)
          // The last text of one that ended without the call answers nothing.
          if (report.kind === 'missing' || 'unstructured' in report.value) continue
          const { commit = null, reread, at, requirements } = report.value
          const asked = helper === undefined ? NaN : begunAt(log.items, helper, round)
          const answers = requirements.map(({ id }) => id).filter((id) => !isReworded(id, asked))
          const mended = (reread ?? []).flatMap(({ entry }) => itemAt(ledger.items, entry, at) ?? [])
          const items = mended.length === 0 ? [stage.item] : [...new Set(mended)]
          const idsOf = (called: 'open' | 'closed'): readonly string[] => (reread ?? []).flatMap(({ entry, state }) => (state === called ? [entry] : []))
          const [open, closed] = [idsOf('open'), idsOf('closed')]
          readings.push({ stage, reader, name, round, isReread: reread !== undefined, items, commit, at, open, closed, answers })
        }
      }
    }
  }
  return {
    ...{ folder, work, session, readings, ordered },
    ...{ plan: plan.kind === 'found' ? plan.value : { format: 1, sessions: [] }, helpers: agents.items.map(({ value }) => value) },
    ...{ orders: orders.items, log: log.items, ledger: ledger.items, entries: openEntries(ledger.items) },
  }
}

/**
 * Whether the later of two stages read what the earlier one did: the same part, or in a review the same range, and of an item
 * every file that still differs. It can have landed work and more on a branch, each of which is read by itself.
 */
export async function isSameReading(
  $: EngineInterface,
  { work: { workspace, kind }, orders }: { readonly work: Pick<Work, 'workspace' | 'kind'>; readonly orders: readonly Filed[] },
  later: SessionStage,
  { stage, item, base, commit, readers }: SessionStage,
): Promise<boolean> {
  if (later.stage !== stage) return false
  if (stage === 'slice') {
    const isOfItem = later.item === item
    if (isOfItem && (kind === 'review' || commit === null || later.commit === null)) return true
    // A part of a review that was cut anew takes in what others held.
    if ((!isOfItem && kind !== 'review') || commit === null || later.commit === null) return false
    const held = readsOf({ readers }, orders)
    if (!(await isIn($, workspace, commit, later.commit, 'no'))) return false
    if (later.base !== null && (await isIn($, workspace, commit, later.base, 'no'))) return false
    const given = readsOf(later, orders)
    const missing = held.filter((path) => !given.includes(path))
    return missing.length === 0 || (await changedPaths($, workspace, base ?? commit, later.commit, missing)).length === 0
  }
  if (commit === null || base === null || later.base === null || later.commit === null) return true
  if (await isOfRange($, workspace, { commit }, { base: later.base, commit: later.commit })) return true
  // In a review two changes can begin at one commit.
  return kind !== 'review' && later.base === base
}

/** The files that the orders of a stage gave its readers. */
export const readsOf = ({ readers }: Pick<SessionStage, 'readers'>, orders: readonly Filed[]): readonly string[] =>
  orders.filter(({ name }) => readers.includes(name)).flatMap(({ name, text }) => readFacts(text, name)?.reads ?? [])

/** The item an entry was given to last at this time, also where `judge` took it off again since, or `null`. */
function itemAt(lines: readonly LedgerLine[], id: string, at: string): string | null {
  const last = lines.findLast(
    (line) => line.id === id && line.event !== 'close' && typeof line.item === 'string' && Date.parse(line.at) <= Date.parse(at),
  )
  return last === undefined || last.event === 'close' ? null : (last.item ?? null)
}

/** What a span of commits is asked with. */
interface Changed {
  readonly paths: readonly string[]
  readonly changedLines: number
}

/** How many read an item by itself, and whether somebody uses it, by `planReaders`. `count` is asked at `thorough` alone. */
export async function neededFor(
  $: EngineInterface,
  { place }: Scope,
  { plan, session, work }: Stand,
  item: PlannedItem,
  count: () => Promise<Changed>,
  isOnePart = work.kind !== 'review' && isOneOfOnePart(plan, item, work.kind),
): Promise<Pick<ItemAsked, 'needed' | 'isUsed'>> {
  const { paths, changedLines } = session.way === 'thorough' ? await count() : { paths: [], changedLines: 0 }
  const high = paths.length === 0 ? { items: [], unreadable: [] } : await dataPaths($, place.workspace, paths)
  const [shut] = high.unreadable
  if (shut !== undefined) throw new FileShut(shut)
  const asked: ReadersAsked = {
    ...{ stage: 'slice', way: session.way, kind: work.kind, items: [item], item, changed: paths, outside: [], changedLines },
    ...{ isHighByPath: high.items.length > 0, isInCommit: true, hasRemote: work.remote !== null, left: [] },
    isOnePart,
  }
  return { needed: planReaders(asked).length, isUsed: isUsedAlone(asked) }
}

/** Whether a list of an order has the requirement in the words of the plan as it is now. Another proof makes it no other one. */
function isHeldIn({ name, text }: Filed, { id, statement }: PlannedRequirement): boolean {
  const facts = readFacts(text, name)
  if (facts === null || !(facts.requirements.includes(id) || facts.holds.includes(id))) return false
  const [opening = ''] = briefTexts.requirement(id, statement, '\0', '').split('\0')
  return text.split('\n').some((line) => line.startsWith(`- ${opening}`))
}

/**
 * Those of these requirements that none of the readings took in as they stand now, so that nobody but who built it has held
 * the result against them: neither has the order of a reader one in the words of today, nor has a reader answered for it with
 * a repair. What a finding asks for is none, since whoever found that reads its repair.
 */
export function notReadAsNow(
  { plan, orders, work }: Pick<Stand, 'plan' | 'orders' | 'work'>,
  readings: Stand['readings'],
  ids: readonly string[],
): readonly string[] {
  const begun = work.sessions.map(({ name }) => name)
  const names = new Set(readings.filter(({ isReread }) => !isReread).flatMap(({ reader, name }) => [reader, name]))
  const given = orders.filter(({ name }) => names.has(name))
  const answered = new Set(readings.filter(({ isReread }) => isReread).flatMap(({ answers }) => answers))
  return (plan.requirements ?? [])
    .filter((one) => ids.includes(one.id) && !isElsewhere(one, begun) && !comesFromLedger(one))
    .filter((one) => !answered.has(one.id) && !given.some((order) => isHeldIn(order, one)))
    .map(({ id }) => id)
}

/**
 * The requirements the item was given, or that got other words, since it was read, by whoever read it by itself or, in a work of
 * several parts, with all else. Of one part whoever reads the whole has the files outside it alone. A repair of the item is
 * read by its finder at either stage.
 */
export function givenSince(stand: Pick<Stand, 'plan' | 'readings' | 'orders' | 'work'>, item: PlannedItem): readonly string[] {
  const { plan, work } = stand
  const isAlone = isOneOfOnePart(plan, item, work.kind)
  const own = new Set(readingsOn(stand, item))
  const readings = stand.readings.filter((one) => {
    const { stage, isReread, items } = one
    if (stage.stage === 'slice') return isReread ? stage.item === item.id : own.has(one)
    return stage.stage !== 'exercise' && (isReread ? items.includes(item.id) : !isAlone)
  })
  return notReadAsNow(stand, readings, item.requirements)
}

export const isGivenMore = (...of: Parameters<typeof givenSince>): boolean => givenSince(...of).length > 0

/** The work of an agent that has not landed. */
export interface Unlanded {
  readonly item: PlannedItem
  readonly branch: string
  /** The commits that `land` made there. */
  readonly landCommits: readonly string[]
}

/**
 * What is missing before this work counts as read. It mends what landed before where its item has landed, and what belongs
 * to no item where nobody was ever sent to build it.
 */
export async function gapOfBranch(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  { item, branch, landCommits }: Unlanded,
): Promise<Gap | null> {
  const { workspace } = scope.place
  if (stand.session.way === 'quick') return null
  const [session, tip] = [`refs/heads/${stand.session.branch ?? ''}`, `refs/heads/${branch}`]
  const listed = await ask($, workspace, ['rev-list', `${session}..${tip}`], 'throws')
  const ends = tipsOf(listed.split('\n').filter((id) => id !== ''), landCommits)
  const newest = ends.at(-1)
  // Where all of it came in already nothing is left to be read.
  if (newest === undefined) return null
  const needs = await neededFor($, scope, stand, item, async () => {
    const base = (await ask($, workspace, ['merge-base', session, newest])).trim()
    return spanOf($, workspace, { base, commit: newest })
  })
  // Beside a change of the coordinator's own to the item a first build is still no repair, and who read that read none of it.
  const isFirst =
    stand.work.kind === 'build' &&
    stand.helpers.some((one) => one.branch === branch && one.job === 'build') &&
    !stand.log.some((line) => isOfKind(line, 'landed') && line.item === item.id && line.agent !== null)
  const isHere = async ({ stage: { commit } }: Ordered): Promise<boolean> =>
    commit !== null && (await isIn($, workspace, commit, tip, 'no')) && !(await isIn($, workspace, commit, session, 'no'))
  const ordered: Ordered[] = []
  for (const one of stand.ordered) if (!isFirst || item.landed === undefined || (await isHere(one))) ordered.push(one)
  const isMend = !isFirst && isRepair(item, stand)
  const missed = findGap(
    {
      ...{ item: item.id, parts: partsAround(stand, item), isRepair: isMend, ...needs, tips: await Promise.all(ends.map((id) => treeOf($, scope, id))) },
      trees: await treesOf($, scope, readingsOn(stand, item)),
    },
    { readings: stand.readings, ordered },
  )
  // What came with a repair its finder answers for too, and where nobody was given it the end asks.
  const given = missed === null && !isMend && needs.needed > 0 ? givenSince(stand, item) : []
  const gap: Gap | null = given.length > 0 ? { kind: 'unread', item: item.id, stage: 'slice', given } : missed
  return gap === null ? null : withSpan($, scope, stand, { gap, item, commit: newest })
}

// The ranges of a review

/** A range of commits that is reviewed, from where it begins to the newest commit somebody was given of it. */
export interface Range {
  readonly base: string
  readonly commit: string
  /** The parts it was cut into. */
  readonly parts: readonly PlannedItem[]
}

/** The stage that gave a part of a review to readers last. */
const cutOf = ({ stages = [] }: Session, { id }: PlannedItem): SessionStage | undefined =>
  stages.findLast((one) => one.stage === 'slice' && one.item === id && one.base !== null && one.commit !== null)

/**
 * Whether what a stage read lies in this range. The commits say it, since the range of a branch grows, and begins elsewhere
 * once another branch was merged into it.
 */
export async function isOfRange(
  $: EngineInterface,
  workspace: string,
  { commit }: Pick<SessionStage, 'commit'>,
  range: Pick<Range, 'base' | 'commit'>,
): Promise<boolean> {
  // Also where git has cleared the commit away since, so that what it held is not taken for a range without a part.
  if (commit === range.commit) return true
  return commit !== null && (await isIn($, workspace, commit, range.commit, 'no')) && !(await isIn($, workspace, commit, range.base, 'no'))
}

/**
 * Whether a branch holds this commit still. The session's own does not count where it began on that commit, nor do those that
 * came from there. What git cannot say counts as a yes.
 */
async function isStillHeld($: EngineInterface, workspace: string, { branch, beganAt }: Session, commit: string): Promise<boolean> {
  const listed = await git($, workspace, ['for-each-ref', '--format=%(refname)', '--contains', commit, 'refs/heads', 'refs/remotes'])
  if (listed === 'missing' || listed.exitCode !== 0) return true
  const isBegun = beganAt !== undefined && (await isIn($, workspace, commit, beganAt, 'no'))
  const isOwn = (ref: string): boolean => ref.startsWith(`refs/heads/${branchOf('')}`) || (isBegun && ref === `refs/heads/${branch ?? ''}`)
  return listed.stdout.split('\n').some((ref) => ref !== '' && !isOwn(ref))
}

/** The parts of a review that were given to readers in this range, and each that a call broke off at before it was. */
export async function partsIn(
  $: EngineInterface,
  { place: { workspace } }: Scope,
  { plan, session }: Pick<Stand, 'plan' | 'session'>,
  range: Pick<Range, 'base' | 'commit'>,
): Promise<readonly { readonly part: PlannedItem; readonly cut: SessionStage | undefined }[]> {
  const found: { part: PlannedItem; cut: SessionStage | undefined }[] = []
  for (const part of plan.items ?? []) {
    if (part.stage !== 'slice' || part.dropped !== undefined) continue
    const cut = cutOf(session, part)
    if (cut === undefined || (await isOfRange($, workspace, cut, range))) found.push({ part, cut })
  }
  return found
}

/**
 * The ranges the session reviews, by the stages that read their parts: the newest first, each before one that lies in it. A
 * change that its author rewrote, by an amended commit or a rebase, is a new one, and the range it had before goes once no
 * branch holds it any more and one asked for later changes a file of it. Another change beside it says nothing of it.
 */
export async function findRanges($: EngineInterface, scope: Scope, stand: Pick<Stand, 'plan' | 'session'>): Promise<readonly Range[]> {
  const { workspace } = scope.place
  const stages = stand.session.stages ?? []
  const all: Pick<Range, 'base' | 'commit'>[] = []
  for (const { base, commit } of stages.toReversed()) {
    if (base === null || commit === null || all.some((one) => one.base === base && one.commit === commit)) continue
    let isReplaced = false
    if (!(await isStillHeld($, workspace, stand.session, commit))) {
      const paths = await changedPaths($, workspace, base, commit)
      for (const later of all) isReplaced ||= (await changedPaths($, workspace, later.base, later.commit, paths)).length > 0
    }
    if (!isReplaced) all.push({ base, commit })
  }
  // The order of the stages does not tell which lies in which, since orders nobody went out with move on to a newer commit.
  const old: typeof all = []
  for (const one of all) {
    let isOld = false
    for (const other of all) isOld ||= other.commit !== one.commit && (await isOfRange($, workspace, one, other))
    if (isOld) old.push(one)
  }
  const ranges: Range[] = []
  for (const { base, commit } of [...all.filter((one) => !old.includes(one)), ...old]) {
    const parts = (await partsIn($, scope, stand, { base, commit })).filter(({ cut }) => cut !== undefined).map(({ part }) => part)
    const isKnown = ({ id }: PlannedItem): boolean => ranges.some((one) => one.parts.some((part) => part.id === id))
    // One without a part of its own had some, which were read anew as those of another range since.
    if (!parts.every(isKnown)) ranges.push({ base, commit, parts })
  }
  return ranges
}

/** What a range changes, the files of it that no part holds, and whether one part holds all of it. */
export async function readRange($: EngineInterface, { place: { workspace } }: Scope, { base, commit, parts }: Range) {
  const changed = await changedPaths($, workspace, base, commit)
  const outside = changed.filter((path) => !parts.some(({ paths }) => paths.includes(path)))
  return { changed, outside, isOnePart: parts.length === 1 && outside.length === 0 }
}

const short = (commit: string): string => commit.slice(0, 12)
export const rangeOf = ({ base, commit }: Pick<Range, 'base' | 'commit'>): string => `${short(base)}..${short(commit)}`

/**
 * The gap with what the call of `review` for it names in a review: the range that holds this commit, and the files of
 * each part around those the item changed, since a file goes into one part.
 */
export async function withSpan(
  $: EngineInterface,
  scope: Scope,
  stand: Pick<Stand, 'plan' | 'session'> & { readonly work: Pick<Work, 'kind'> },
  { gap, item, commit }: { readonly gap: Gap; readonly item: PlannedItem; readonly commit: string },
): Promise<Gap> {
  if (stand.work.kind !== 'review') return gap
  const ranges = await findRanges($, scope, stand)
  const { workspace } = scope.place
  let range: Range | undefined
  let end = commit
  for (const one of ranges) {
    // The range as it was read last, or as this commit has brought it on.
    const isBehind = one.parts.some(({ id }) => id === item.id) || (await isOfRange($, workspace, { commit }, one))
    if (range !== undefined || !(isBehind || (await isOfRange($, workspace, one, { base: one.base, commit })))) continue
    range = one
    if (isBehind) end = one.commit
  }
  const base = range?.base ?? stand.session.beganAt
  if (base === undefined) return gap
  const changed = await changedPaths($, workspace, base, end)
  const own = changed.filter((path) => isDeclared(item, path))
  const around = (range?.parts ?? []).filter(({ paths }) => paths.some((path) => own.includes(path))).flatMap(({ paths }) => paths)
  const paths = changed.filter((path) => own.includes(path) || around.includes(path))
  const span = { range: rangeOf({ base, commit: end }), ...(paths.length === 0 || paths.length === changed.length ? {} : { paths }) }
  return { ...gap, span }
}

// A result in no commit

/**
 * Whether a file was handed to somebody who read the whole of a result, by the orders of each such reading that came to its
 * end: as a copy, or by its name where it may be private and was not copied. Whoever tries the result out, or reads what
 * somebody left, has the file named too and is not asked to read it.
 */
export function handedOver({ ordered, readings, orders }: Pick<Stand, 'ordered' | 'readings' | 'orders'>): (path: string) => boolean {
  const names = ordered
    .filter((one) => ['whole', 'final'].includes(one.stage.stage) && isReadBy(one.readers.length, one, readings))
    .flatMap(({ stage: { readers, further = [] } }) => readers.filter((reader) => !further.some(({ name }) => name === reader)))
  const [, notCopied = ''] = readerTexts.results({ results: [], left: ['\0'], lost: [] }).split('\n')
  const [opening = '', closing = ''] = notCopied.split('\0')
  const given = orders.flatMap(({ name, text }) => {
    if (!names.includes(name)) return []
    const line = text.split('\n').find((one) => one.trimStart().startsWith(opening))?.trimStart()
    return [...(readFacts(text, name)?.reads ?? []), ...(line?.slice(opening.length, -closing.length).split(', ') ?? [])]
  })
  const known = new Set(given.map(fold))
  return (path) => known.has(fold(path))
}

/** The plan can spell a name in other letters than the disk, from which an order takes it. */
const fold = (path: string): string => path.normalize().toLowerCase()

/**
 * The items whose result is there though it is in no commit, each with when it was made first and when it changed last. Their
 * paths are the files: for a folder those in it that are of this session, as `filesAt` tells.
 */
export async function findResults(
  $: EngineInterface,
  { place: { workspace } }: Scope,
  stand: Stand,
): Promise<readonly { readonly item: PlannedItem; readonly first: number; readonly last: number }[]> {
  const { plan, work, session, helpers, log } = stand
  const found: { item: PlannedItem; first: number; last: number }[] = []
  const begun = work.sessions.map(({ name }) => name)
  const since = Date.parse(session.start)
  const isGiven = handedOver(stand)
  // Nothing says when a file with an older date came there, so it counts as changed until somebody has read it.
  const changedAt = ({ path, at }: FileAt): number | null => (at === null || at >= since || isGiven(path) ? at : Number.MAX_SAFE_INTEGER)
  for (const item of partsOf(plan, work.kind).filter((one) => !isStage(one) && !hasNothingLeft(one, plan, begun))) {
    const own = helpers.filter((one) => one.item === item.id && one.session === session.name)
    const reports = acceptedOf(own, log)
    const isWaiting = own.length > 0 && !own.some(({ name }) => log.filter((line) => isOfKind(line, 'judged')).findLast((line) => line.agent === name)?.verdict === 'accepted')
    if (isWaiting) continue
    const files = (await Promise.all(item.paths.map((path) => filesAt($, workspace, path, since)))).flat()
    const [first = Math.min(...files.flatMap(({ at }) => at ?? []))] = reports
    // The coordinator's own stands where the plan says, and nobody reports on it.
    if (Number.isFinite(first)) found.push({ item: { ...item, paths: files.map(({ path }) => path) }, first, last: Math.max(first, ...reports, ...files.flatMap((file) => changedAt(file) ?? [])) })
  }
  return found
}

/** A file by its path from the project's folder, with when it changed: `null` where nothing is there. */
interface FileAt {
  readonly path: string
  readonly at: number | null
}

/**
 * What a program writes for itself, such as the `.DS_Store` that a Mac leaves in each folder it shows, and the file beside a
 * document that is open in Word or Excel: https://support.microsoft.com/en-us/kb/313472.
 */
const isOfProgram = (name: string): boolean => name.startsWith('.') || name.startsWith('~$') || name === 'node_modules' || name === '__pycache__'

/**
 * The file that a path names, or each in a folder that changed since then or that Git does not hold as it is, since what was
 * copied in, also in place of another file, can keep the date it had before.
 */
export async function filesAt($: EngineInterface, workspace: string, path: string, since: number): Promise<readonly FileAt[]> {
  // As Git and an order name it. The project's own folder is the empty name.
  const top = path.replaceAll('\\', '/').replace(/\/$/, '').replace(/^\.(?:\/|$)/, '')
  const at = (own: string): string => (own === '' ? workspace : `${workspace}/${own}`)
  const stat = await $.fs.stat(at(top)).catch(() => null)
  if (stat?.kind !== 'dir') return [{ path: top, at: stat?.kind === 'file' ? stat.mtimeMs : null }]
  const listed = await git($, workspace, ['--literal-pathspecs', 'ls-files', '--others', '--modified', '--exclude-standard', '-z', '--', top === '' ? '.' : top])
  // A folder without Git has no such list.
  const changed = new Set(listed === 'missing' || listed.exitCode !== 0 ? [] : listed.stdout.split('\0'))
  const found: FileAt[] = []
  for (let level: readonly string[] = [top]; level.length > 0; ) {
    const lists = await takeInGroups(level, async (folder) => {
      const inside = await reach($, at(folder), $.fs.list(at(folder)))
      if (inside.kind === 'unreadable') throw new FileShut(inside.file)
      return (inside.kind === 'found' ? inside.value : []).flatMap((one) => (one.isLink || isOfProgram(one.name) ? [] : [{ ...one, path: folder === '' ? one.name : `${folder}/${one.name}` }]))
    })
    const all = lists.flat()
    found.push(...all.flatMap(({ kind, mtimeMs, path: own }) => (kind === 'file' && (mtimeMs >= since || changed.has(own)) ? [{ path: own, at: mtimeMs }] : [])))
    level = all.flatMap((one) => (one.kind === 'dir' ? [one.path] : []))
  }
  return found
}

/** When each report of these agents was accepted. */
const acceptedOf = (agents: readonly Helper[], log: readonly LogLine[]): readonly number[] =>
  log.flatMap((line) => (isOfKind(line, 'judged') && line.verdict === 'accepted' && agents.some(({ name }) => name === line.agent) ? [Date.parse(line.at)] : []))

/** The parts of a review that hold every file of the item, in their order. */
export const partsAround = ({ plan, work }: Pick<Stand, 'plan' | 'work'>, { paths }: PlannedItem): readonly string[] =>
  work.kind !== 'review' || paths.length === 0
    ? []
    : (plan.items ?? []).filter((one) => one.stage === 'slice' && paths.every((path) => isDeclared(one, path))).map(({ id }) => id)

/** The readings that can be about the item: its own, those of a part around it, and any of a fix, whose commit says which. */
export function readingsOn(stand: Pick<Stand, 'plan' | 'readings' | 'work'>, item: PlannedItem): readonly Reading[] {
  const ids = [item.id, ...partsAround(stand, item)]
  return stand.readings.filter(({ isReread, items }) => isReread || items.some((id) => ids.includes(id)))
}

/**
 * Whether what an agent does on the item mends something: the item has landed, or no agent was ever sent to build it. In a
 * review everything that lands repairs what it found.
 */
export const isRepair = ({ id, landed }: Pick<PlannedItem, 'id' | 'landed'>, { helpers, work }: Pick<Stand, 'helpers' | 'work'>): boolean =>
  work.kind === 'review' ||
  landed !== undefined ||
  helpers.filter(({ item, type }) => item === id && type === 'orchestra:writer').every(({ job }) => job === 'fix')

/** What each commit holds that git was asked about, for the length of a call. It never changes, so git is asked once. */
const heldBy = new WeakMap<Scope['place'], Map<string, string>>()

function knownOf(place: Scope['place']): Map<string, string> {
  const known = heldBy.get(place) ?? new Map<string, string>()
  heldBy.set(place, known)
  return known
}

/** Git's id of all that the commit of this id holds. */
export async function treeOf($: EngineInterface, { place }: Pick<Scope, 'place'>, commit: string): Promise<string> {
  const known = knownOf(place)
  const tree = known.get(commit) ?? (await treeAt($, place.workspace, commit))
  known.set(commit, tree)
  return tree
}

/**
 * Git's id of all that each commit held that was read. One that git has cleared away since is left out. Git is asked for all of
 * them at once, and by each alone where it does not know one of them.
 */
export async function treesOf(
  $: EngineInterface,
  { place, signal }: Scope,
  readings: readonly Reading[],
): Promise<ReadonlyMap<string, string>> {
  const commits = new Set(readings.flatMap(({ commit }) => commit ?? []))
  const known = knownOf(place)
  const unknown = [...commits].filter((commit) => !known.has(commit))
  if (unknown.length > 1) {
    const answer = await git($, place.workspace, ['rev-parse', ...unknown.map((commit) => `${commit}^{tree}`)]).catch(() => 'missing' as const)
    const held = answer === 'missing' || answer.exitCode !== 0 ? [] : answer.stdout.trim().split('\n')
    signal.throwIfAborted()
    for (const [index, tree] of held.entries()) known.set(unknown[index] ?? '', tree)
  }
  const trees = new Map<string, string>()
  for (const commit of commits) {
    const tree = await treeOf($, { place }, commit).catch(() => null)
    signal.throwIfAborted()
    if (tree !== null) trees.set(commit, tree)
  }
  return trees
}
