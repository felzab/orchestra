// What was read of a work and by whom, from its orders and the reports its readers filed.
import type { EngineInterface } from 'claude-code'
import {
  findGap,
  type FindingFacts,
  type Gap,
  isAccepted,
  type ItemAsked,
  type Ordered,
  type Reading,
  type Readings,
  tipsOf,
} from '../core/covered.ts'
import { isDeclared } from '../core/declared.ts'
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
import { isOneOfOnePart, isUsedAlone, planReaders, type ReadersAsked } from '../core/readers.ts'
import {
  asHelper,
  asLedgerLine,
  asLogLine,
  asPlan,
  asReport,
  asWork,
  type LedgerLine,
  type LogLine,
  openEntries,
  type Plan,
  type PlannedItem,
  type Session,
  type Work,
} from '../core/records.ts'
import type { Scope, Unreadable } from '../core/types.ts'
import { type Filed, readOrders } from './agents.ts'
import { treeAt } from './changed-count.ts'
import { dataPaths } from './checklists.ts'
import { spanOf } from './frozen-copy.ts'
import { ask } from './git.ts'
import { reach, readEntries, readJson, readLines } from './store.ts'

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
  readonly left: readonly { readonly what: string; readonly left: string }[]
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
  const left: { what: string; left: string }[] = []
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
          readings.push({ stage, reader, name, round, isReread: reread !== undefined, items, commit, open })
          unread = report.value.unread ?? unread
        }
      }
      if (session.stages?.includes(stage) === true && stage.further?.some(({ of }) => chain.includes(of)) !== true) left.push(...unread)
    }
  }
  return {
    ...{ folder, work, session, readings, ordered, left },
    ...{ plan: plan.kind === 'found' ? plan.value : { format: 1, sessions: [] }, helpers: agents.items.map(({ value }) => value) },
    ...{ orders: orders.items, log: log.items, ledger: ledger.items, entries: openEntries(ledger.items) },
  }
}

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
): Promise<Pick<ItemAsked, 'needed' | 'isUsed'>> {
  const { paths, changedLines } = session.way === 'thorough' ? await count() : { paths: [], changedLines: 0 }
  const high = paths.length === 0 ? { items: [], unreadable: [] } : await dataPaths($, place.workspace, paths)
  const [shut] = high.unreadable
  if (shut !== undefined) throw new FileShut(shut)
  const asked: ReadersAsked = {
    ...{ stage: 'slice', way: session.way, kind: work.kind, items: [item], item, changed: paths, outside: [], changedLines },
    ...{ isHighByPath: high.items.length > 0, isInCommit: true, hasRemote: work.remote !== null, left: [] },
    isOnePart: isOneOfOnePart(plan, item, work.kind),
  }
  return { needed: planReaders(asked).length, isUsed: isUsedAlone(asked) }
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
  return findGap(
    {
      ...{ item: item.id, parts: partsAround(stand, item), isRepair: isRepair(item, stand), ...needs, tips: await Promise.all(ends.map((id) => treeAt($, workspace, id))) },
      trees: await treesOf($, scope, readingsOn(stand, item)),
    },
    stand,
  )
}

/** The parts of a review that hold every file of the item, in their order. */
export const partsAround = ({ plan, work }: Pick<Stand, 'plan' | 'work'>, { paths }: PlannedItem): readonly string[] =>
  work.kind !== 'review' || paths.length === 0
    ? []
    : (plan.items ?? []).filter((one) => one.stage === 'slice' && paths.every((path) => isDeclared(one, path))).map(({ id }) => id)

/** The readings that can be about the item: its own, those of a part around it, and any of a fix, whose commit says which. */
export function readingsOn(stand: Stand, item: PlannedItem): readonly Reading[] {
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

/** Git's id of all that each commit held that was read. One that git has cleared away since is left out. */
export async function treesOf(
  $: EngineInterface,
  { place, signal }: Scope,
  readings: readonly Reading[],
): Promise<ReadonlyMap<string, string>> {
  const commits = new Set(readings.flatMap(({ commit }) => commit ?? []))
  const trees = new Map<string, string>()
  for (const commit of commits) {
    const tree = await treeAt($, place.workspace, commit).catch(() => null)
    signal.throwIfAborted()
    if (tree !== null) trees.set(commit, tree)
  }
  return trees
}
