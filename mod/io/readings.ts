// What was read of a work and by whom, from its orders and the reports its readers filed.
import type { EngineInterface } from 'claude-code'
import {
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
  ledgerFolder,
  logFolder,
  planFile,
  reportFile,
  reportsFolder,
  workFile,
} from '../core/paths.ts'
import { hasNothingLeft, isElsewhere } from '../core/ready.ts'
import { isOneOfOnePart, isStage, isUsedAlone, partsOf, planReaders, type ReadersAsked } from '../core/readers.ts'
import {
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
  type Session,
  type SessionStage,
  type Work,
} from '../core/records.ts'
import type { Scope, Unreadable } from '../core/types.ts'
import { readerTexts } from '../text/review-orders.ts'
import { type Filed, readOrders } from './agents.ts'
import { changedPaths, treeAt } from './changed-count.ts'
import { dataPaths } from './checklists.ts'
import { spanOf } from './frozen-copy.ts'
import { ask, git, isIn } from './git.ts'
import { reach, readEntries, readJson, readLines } from './store.ts'
import { branchOf } from './tree-record.ts'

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
  readonly folder: string
  readonly work: Work
  readonly session: Session
  readonly plan: Plan
  readonly orders: readonly Filed[]
  readonly log: readonly LogLine[]
  readonly ledger: readonly LedgerLine[]
  /** What each accepted report says its reader did not read, but for what one more reader was given. */
  readonly left: readonly { readonly stage: SessionStage; readonly what: string; readonly left: string }[]
}

/** Reads it for the open session of the work in this folder, or for its last. It throws `FileShut`. */
export async function readStand($: EngineInterface, folder: string): Promise<Stand> {
  const reports = reportsFolder(folder)
  const [record, plan, agents, orders, log, ledger, filed] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readOrders($, folder),
    readLines($, logFolder(folder), asLogLine),
    readLines($, ledgerFolder(folder), asLedgerLine),
    reach($, reports, $.fs.list(reports)),
  ])
  const [shut] = [
    ...[record, plan, filed].flatMap((one) => (one.kind === 'unreadable' ? [one.file] : [])),
    ...[...agents.unreadable, ...orders.unreadable, ...ledger.unreadable],
    // A damaged line stays so. A judgement that stood in it is missing, and its report then counts as not accepted.
    ...log.unreadable.filter(({ cause }) => cause !== 'broken'),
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
  const names = new Set(filed.kind === 'found' ? filed.value.map(({ name }) => name) : [])
  const readings: Reading[] = []
  const ordered: Ordered[] = []
  const leaves: { stage: SessionStage; what: string; left: string }[] = []
  for (const stage of work.sessions.flatMap(({ stages = [] }) => stages)) {
    const chains = stage.readers.map((reader) => ({ reader, chain: chainOf(reader) }))
    ordered.push({
      stage,
      readers: chains.map(({ reader, chain }) => ({ reader, job: jobOf(reader), last: chain.at(-1) ?? reader })),
    })
    for (const { reader, chain } of chains) {
      let unread: readonly { readonly what: string; readonly left: string }[] = []
      for (const name of chain) {
        const rounds = agents.items.find(({ value }) => value.name === name)?.value.rounds ?? 1
        for (let round = 1; round <= rounds; round += 1) {
          if (!names.has(`${name}.${String(round)}.json`) || !isAccepted(name, round, log.items)) continue
          const report = await readJson($, reportFile(folder, name, round), asReport)
          if (report.kind === 'unreadable') throw new FileShut(report.file)
          // The last text of one that ended without the call answers nothing.
          if (report.kind === 'missing' || 'unstructured' in report.value) continue
          const { commit = null, reread, at } = report.value
          const mended = (reread ?? []).flatMap(({ entry }) => itemAt(ledger.items, entry, at) ?? [])
          const items = mended.length === 0 ? [stage.item] : [...new Set(mended)]
          const open = (reread ?? []).flatMap(({ entry, state }) => (state === 'open' ? [entry] : []))
          readings.push({ stage, reader, name, round, isReread: reread !== undefined, items, commit, at, open })
          unread = report.value.unread ?? unread
        }
      }
      if (session.stages?.includes(stage) === true && stage.further?.some(({ of }) => chain.includes(of)) !== true) {
        leaves.push(...unread.map((one) => ({ stage, ...one })))
      }
    }
  }
  const left: Stand['left'][number][] = []
  for (const { stage, what, left: rest } of leaves) {
    // Whoever read the same once more behind it read that too.
    const isReadBy = (later: SessionStage): boolean =>
      later.readers.every((reader) => readings.some((one) => one.stage === later && one.reader === reader && !one.isReread))
    const all = ordered.map((one) => one.stage)
    let isRead = false
    for (const later of all.slice(all.indexOf(stage) + 1)) isRead ||= isReadBy(later) && (await isSameReading($, { work, session, orders: orders.items }, later, stage))
    if (!isRead) left.push({ stage, what, left: rest })
  }
  return {
    ...{ folder, work, session, readings, ordered, left },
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
  { work: { workspace, kind }, session, orders }: {
    readonly work: Pick<Work, 'workspace' | 'kind'>
    readonly session: Session
    readonly orders: readonly Filed[]
  },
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
    const isBecome = base !== null && later.base !== null && (await hasBecome($, workspace, { session, orders }, { base, commit, paths: held }, { base: later.base, commit: later.commit }))
    if (!isBecome && !(await isIn($, workspace, commit, later.commit, 'no'))) return false
    if (later.base !== null && (await isIn($, workspace, commit, later.base, 'no'))) return false
    const given = readsOf(later, orders)
    const missing = held.filter((path) => !given.includes(path))
    return missing.length === 0 || (await changedPaths($, workspace, base ?? commit, later.commit, missing)).length === 0
  }
  if (commit === null || base === null || later.base === null || later.commit === null) return true
  if (await isOfRange($, workspace, { commit }, { base: later.base, commit: later.commit })) return true
  // In a review two changes can begin at one commit.
  if (kind !== 'review') return later.base === base
  return hasBecome($, workspace, { session, orders }, { base, commit }, { base: later.base, commit: later.commit })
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

/** Whether the item was given a requirement that the order of nobody who has read it by itself names, so that it was read against less. */
export function isGivenMore(stand: Pick<Stand, 'plan' | 'readings' | 'orders' | 'work'>, item: PlannedItem): boolean {
  const { plan, orders, work } = stand
  const own = readingsOn(stand, item).filter(({ stage, isReread }) => stage.stage === 'slice' && !isReread)
  const names = new Set(own.flatMap(({ reader, name }) => [reader, name]))
  const held = orders.filter(({ name }) => names.has(name)).flatMap(({ name, text }) => readFacts(text, name) ?? [])
  const begun = work.sessions.map(({ name }) => name)
  const owed = (plan.requirements ?? []).filter((one) => item.requirements.includes(one.id) && !isElsewhere(one, begun))
  return !owed.every(({ id }) => held.some(({ requirements, holds }) => requirements.includes(id) || holds.includes(id)))
}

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
  // Whoever reads a repair looks at what was found alone.
  const isOwed = missed === null && !isMend && needs.needed > 0 && isGivenMore(stand, item)
  const gap: Gap | null = isOwed ? { kind: 'unread', item: item.id, stage: 'slice' } : missed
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
 * The names of the branches that stood at one commit and later at the other, and at the first no more, as Git's reflog holds
 * it: https://git-scm.com/docs/git-reflog. A branch of a remote has a reflog of its own, by which a `git fetch` tells of what
 * somebody else pushed anew. Where Git has none, as in a fresh clone or behind a deleted branch, nothing says that they moved.
 */
async function movedFrom($: EngineInterface, workspace: string, commit: string, later: string): Promise<readonly string[]> {
  const listed = await git($, workspace, ['log', '-g', '--branches', '--remotes', '--format=%gD %H'])
  if (listed === 'missing' || listed.exitCode !== 0) return []
  // Of each branch the newest entry comes first.
  const newest = new Map<string, string>()
  const moved: string[] = []
  for (const line of listed.stdout.split('\n')) {
    const [, ref = '', id = ''] = /^(.+)@\{.*\} (\w+)$/.exec(line) ?? []
    if (id !== commit && id !== later) continue
    if (!newest.has(ref)) newest.set(ref, id)
    if (id === commit && newest.get(ref) === later) moved.push(nameOf(ref))
  }
  return moved
}

/** The name of a branch, which that of a remote shares with the one here that follows it. */
const nameOf = (ref: string): string => ref.replace(/^refs\/(?:heads|remotes\/[^/]+)\//, '')

/**
 * Whether a branch holds this commit still, so that it is a change of its own. The branches of these names do not count, nor
 * the session's, where that began on it, and those that came from there. What git cannot say counts as a yes.
 */
async function isStillHeld($: EngineInterface, workspace: string, { branch, beganAt }: Session, commit: string, names: readonly string[]): Promise<boolean> {
  const listed = await git($, workspace, ['for-each-ref', '--format=%(refname)', '--contains', commit, 'refs/heads', 'refs/remotes'])
  if (listed === 'missing' || listed.exitCode !== 0) return true
  const isBegun = beganAt !== undefined && (await isIn($, workspace, commit, beganAt, 'no'))
  const isOwn = (ref: string): boolean => ref.startsWith(`refs/heads/${branchOf('')}`) || (isBegun && ref === `refs/heads/${branch ?? ''}`)
  return listed.stdout.split('\n').some((ref) => ref !== '' && !isOwn(ref) && !names.includes(nameOf(ref)))
}

/**
 * Whether two ranges have a commit in common by its author and the time it was written, which `git commit --amend` and
 * `git rebase` keep. One branch can be used for one change and then for another, and those have none.
 */
async function shareCommit($: EngineInterface, workspace: string, ranges: readonly Pick<Range, 'base' | 'commit'>[]): Promise<boolean> {
  const [some = [], others = []] = await Promise.all(
    ranges.map(async ({ base, commit }) => (await ask($, workspace, ['log', '--no-show-signature', '--no-merges', '--format=%at %ae', `${base}..${commit}`], 'throws')).split('\n')),
  )
  return some.some((one) => one !== '' && others.includes(one))
}

/** What tells whether one range is the newer state of another. Without the orders Git's record alone tells it. */
type Told = Pick<Stand, 'session'> & Partial<Pick<Stand, 'orders'>>

/**
 * Whether a reader of the whole was given a part at this later commit that was read at the first one, as its order says.
 * `review` writes such an order only for a range that is the newer state, and it stays where Git's record goes with a branch.
 */
function wasHandedOn({ session: { stages = [] }, orders = [] }: Told, commit: string, later: string): boolean {
  return stages.some((whole, at) => {
    if (whole.stage === 'slice' || whole.commit !== later) return false
    const texts = orders.flatMap(({ name, text }) => (whole.readers.includes(name) ? [text] : []))
    const cuts = stages.slice(0, at).filter((one) => one.stage === 'slice' && one.commit === commit)
    return cuts.some(({ item }) => texts.some((text) => new RegExp(`^(?:- Item of the plan:| {2}-) ${item} "`, 'm').test(text)))
  })
}

/**
 * Whether this range is what its author made of a change whose files were read before, by an amended commit or a rebase. A
 * range that changes none of these files is another change, and so is each of which Git does not tell for certain: one that is
 * asked for twice costs a reading, and one that is taken for read costs what nobody read. Without `paths` all that the
 * change held was read.
 */
async function hasBecome(
  $: EngineInterface,
  workspace: string,
  told: Told,
  { base, commit, paths }: Pick<Range, 'base' | 'commit'> & { readonly paths?: readonly string[] },
  range: Pick<Range, 'base' | 'commit'>,
): Promise<boolean> {
  if (range.commit === commit) return false
  const { session } = told
  const names = await movedFrom($, workspace, commit, range.commit)
  if (wasHandedOn(told, commit, range.commit)) {
    // The branch can have been set back since.
    if ((await movedFrom($, workspace, range.commit, commit)).length > 0) return false
  } else if (names.length === 0 || (await isStillHeld($, workspace, session, commit, names))) return false
  if (!(await isIn($, workspace, base, range.base, 'no')) || (await isRepairOf($, workspace, session, range.commit))) return false
  // What it held already before is no newer state of it.
  if (await isIn($, workspace, range.commit, commit, 'no')) return false
  const read = paths ?? (await changedPaths($, workspace, base, commit))
  if (!(await changedPaths($, workspace, range.base, range.commit)).some((path) => read.includes(path))) return false
  return shareCommit($, workspace, [{ base, commit }, range])
}

/** Whether a commit was made in this session, as a repair of what is reviewed, and so is none of its author's. */
async function isRepairOf($: EngineInterface, workspace: string, { branch, beganAt }: Session, commit: string): Promise<boolean> {
  if (branch === null || beganAt === undefined || (await isIn($, workspace, commit, beganAt, 'no'))) return false
  return isIn($, workspace, commit, `refs/heads/${branch}`, 'no')
}

/**
 * The parts of a review that were given to readers in this range, and each that a call broke off at before it was. One that
 * was read before the author rewrote the change is a part of what it became, where that still changes a file of it.
 */
export async function partsIn(
  $: EngineInterface,
  scope: Scope,
  { plan, session, orders }: Pick<Stand, 'plan'> & Told,
  range: Pick<Range, 'base' | 'commit'>,
): Promise<readonly { readonly part: PlannedItem; readonly cut: SessionStage | undefined }[]> {
  const { workspace } = scope.place
  const isBefore = async ({ paths }: PlannedItem, { base, commit }: SessionStage): Promise<boolean> =>
    base !== null &&
    commit !== null &&
    (await hasBecome($, workspace, { session, orders }, { base, commit, paths }, range))
  const found: { part: PlannedItem; cut: SessionStage | undefined }[] = []
  for (const part of plan.items ?? []) {
    if (part.stage !== 'slice' || part.dropped !== undefined) continue
    const cut = cutOf(session, part)
    if (cut === undefined || (await isOfRange($, workspace, cut, range)) || (await isBefore(part, cut))) found.push({ part, cut })
  }
  return found
}

/** The ranges the session reviewed, by the stages that read their parts: the newest first, each before an older state of the same change. */
export async function findRanges($: EngineInterface, scope: Scope, stand: Pick<Stand, 'plan'> & Told): Promise<readonly Range[]> {
  const { workspace } = scope.place
  const all: Pick<Range, 'base' | 'commit'>[] = []
  for (const { base, commit } of (stand.session.stages ?? []).toReversed()) {
    if (base !== null && commit !== null && !all.some((one) => one.base === base && one.commit === commit)) all.push({ base, commit })
  }
  // A newer state of the same change goes first. The order of the stages does not tell: `end` can have named an old range
  // before anybody asked for the new one, and orders nobody went out with move on to a newer commit.
  const old: typeof all = []
  for (const one of all) {
    const others = all.filter(({ commit }) => commit !== one.commit)
    let isOld = false
    for (const other of others) isOld ||= (await isOfRange($, workspace, one, other)) || (await hasBecome($, workspace, stand, one, other))
    if (isOld) old.push(one)
  }
  const ranges: Range[] = []
  for (const { base, commit } of [...all.filter((one) => !old.includes(one)), ...old]) {
    const parts = (await partsIn($, scope, stand, { base, commit })).filter(({ cut }) => cut !== undefined).map(({ part }) => part)
    const isKnown = ({ id }: PlannedItem): boolean => ranges.some((one) => one.parts.some((part) => part.id === id))
    // One whose whole was asked for had parts then, and where Git no longer tells which, it is still a state of its own.
    const isPartless = parts.length === 0 && (stand.session.stages ?? []).some((one) => one.stage !== 'slice' && one.base === base && one.commit === commit)
    if (!isPartless && parts.every(isKnown)) continue
    // Of a change that was rewritten the newer range stands for all, also for a part whose files are in it no more.
    let isReplaced = false
    for (const newer of ranges) {
      isReplaced ||= isPartless && (await isOfRange($, workspace, { commit }, newer))
      if (!(await hasBecome($, workspace, stand, { base, commit }, newer))) continue
      isReplaced ||= isPartless
      for (const one of stand.session.stages ?? []) {
        const isTaken = one.stage === 'slice' && newer.parts.some(({ id }) => id === one.item)
        isReplaced ||= isTaken && (await isOfRange($, workspace, one, { base, commit }))
      }
    }
    if (!isReplaced) ranges.push({ base, commit, parts })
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
  stand: Pick<Stand, 'plan'> & Told & { readonly work: Pick<Work, 'kind'> },
  { gap, item, commit }: { readonly gap: Gap; readonly item: PlannedItem; readonly commit: string },
): Promise<Gap> {
  if (stand.work.kind !== 'review') return gap
  const ranges = await findRanges($, scope, stand)
  const { workspace } = scope.place
  let range: Range | undefined
  let end = commit
  for (const one of ranges) {
    // The range as it was read last, which a part of it belongs to also where the change was rewritten, or as this commit has
    // brought it on.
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

/** Git's id of all that the commit of this id holds. */
export async function treeOf($: EngineInterface, { place }: Pick<Scope, 'place'>, commit: string): Promise<string> {
  const known = heldBy.get(place) ?? new Map<string, string>()
  heldBy.set(place, known)
  const tree = known.get(commit) ?? (await treeAt($, place.workspace, commit))
  known.set(commit, tree)
  return tree
}

/** Git's id of all that each commit held that was read. One that git has cleared away since is left out. */
export async function treesOf(
  $: EngineInterface,
  { place, signal }: Scope,
  readings: readonly Reading[],
): Promise<ReadonlyMap<string, string>> {
  const commits = new Set(readings.flatMap(({ commit }) => commit ?? []))
  const trees = new Map<string, string>()
  for (const commit of commits) {
    const tree = await treeOf($, { place }, commit).catch(() => null)
    signal.throwIfAborted()
    if (tree !== null) trees.set(commit, tree)
  }
  return trees
}
