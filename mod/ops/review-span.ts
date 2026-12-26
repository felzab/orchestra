// What a call of `review` has read: the branch of a writer, a change of the coordinator's own, what the session changed, a
// range of commits that stands already, or files in no commit.
import type { EngineInterface } from 'claude-code'
import { goesIntoGit, isDeclared } from '../core/declared.ts'
import { isWriter } from '../core/jobs.ts'
import { isReaderText } from '../core/pages.ts'
import { isLockFile, mostInPiece } from '../core/pieces.ts'
import { liesIn } from '../core/places.ts'
import { planFile, reportFile, reportPage } from '../core/paths.ts'
import { isOneOfOnePart, isStage, needsShell, partsOf, type ReadersAsked } from '../core/readers.ts'
import { isOfSession } from '../core/ready.ts'
import { isSimple } from '../core/simple.ts'
import {
  asPlan,
  asReport,
  type Helper,
  isOfKind,
  type PlannedItem,
  type Report,
  type SessionStage,
} from '../core/records.ts'
import type { Call, Outcome } from '../core/types.ts'
import { changedPaths, countByPath, countCommit } from '../io/changed-count.ts'
import { isPrivateName } from '../io/commit-own.ts'
import { ruleFor } from '../io/deny-rules.ts'
import { spanOf } from '../io/frozen-copy.ts'
import { ask, commitAt, git, isIn } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import type { Live } from '../io/holder.ts'
import {
  FileShut,
  findResults,
  gapOfBranch,
  isOfRange,
  partsIn,
  type Range,
  readRange,
  readStand as readReadings,
  type Stand as Readings,
} from '../io/readings.ts'
import { reach, readJson } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { endUnreadable, nameFile } from '../io/work.ts'
import { spellOrNull } from '../io/workspace.ts'
import { briefCallTexts } from '../text/brief.ts'
import { reviewAnswers as texts } from '../text/review-orders.ts'
import { gateStand } from './gate-stand.ts'
import { findOutside, isHeldBy } from './end-review.ts'
import { landedHere, landingsAt, movedSince, unreadLandings } from './landing-reading.ts'
import { leftUnread, lookAtReaders } from './review-end.ts'
import { newestFirst } from './undo-parts.ts'

/** The work as the call read it, and as the landing and the end see it. */
export interface Stand extends Readings {
  readonly live: Live
  /** The names of the agents whose start is held back. */
  readonly held: readonly string[]
}

/** What is read, and what `planReaders` is asked with. */
export interface Target
  extends Pick<ReadersAsked, 'items' | 'item' | 'changed' | 'outside' | 'changedLines' | 'isInCommit' | 'isOnePart'>,
    Pick<SessionStage, 'commit' | 'base' | 'tree'> {
  /** The plan's own item the orders are rendered on, or what the item of the stage is made of. */
  readonly on: PlannedItem | Pick<PlannedItem, 'paths' | 'face' | 'flows'>
  /** The tree of the writer whose work is read there. */
  readonly writersTree: string | null
  /** The only paths of the span that are read, or none for all of them. */
  readonly only: readonly string[]
  /** What each item changed, by its id. */
  readonly pathsOf: ReadonlyMap<string, readonly string[]>
  /** The lines of each changed path that count for the size of the work, where more changed than one piece holds. */
  readonly linesOf?: ReadonlyMap<string, number>
  /** How many files a merge of this branch brought, which are no change of the work and stand not among those. */
  readonly brought?: { readonly count: number; readonly branch: string }
  /** The files that hold a result in no commit, and those a report names as such and that are not there. */
  readonly results: readonly string[]
  readonly lost: readonly string[]
  /** Those it names that are none of the result, or nobody's to copy. */
  readonly left: readonly string[]
  /** For work that stands on no merged state: who wrote it and what its checks ended with, `null` where nothing says it. */
  readonly checks?: { readonly of: string; readonly ran: Checks | null }
  /** The pages of what a study beside the code found. */
  readonly studies: readonly string[]
  /** The ids of the items that are not built yet. */
  readonly ahead: readonly string[]
  /** What landed behind the commit that is read. */
  readonly later: readonly string[]
  /** The parts of a review whose files all stand in this one, which takes their place. */
  readonly replaces: readonly string[]
}

type Checks = readonly { readonly check: string; readonly exitCode: number }[]

/** What a call of a stage may say of what is read. */
interface Asked {
  readonly stage: 'slice' | 'whole' | 'exercise'
  readonly item?: string
  readonly flow?: string
  readonly span?: {
    readonly range: string
    readonly paths?: readonly string[]
    readonly face?: boolean
    readonly flows?: readonly string[]
  }
}
export const askedIn = ({ input }: Call): Asked => input as unknown as Asked

/** What every target but one of an item alone has in common. */
const nothing = {
  ...{ item: null, items: [], changed: [], outside: [], changedLines: 0, writersTree: null, only: [] },
  ...{ pathsOf: new Map<string, readonly string[]>(), results: [], lost: [], left: [], studies: [], ahead: [], later: [], replaces: [] },
} satisfies Partial<Target>

export async function readStand($: EngineInterface, live: Live): Promise<Stand | Outcome> {
  try {
    const stand = await readReadings($, live.folder)
    const held = stand.entries.flatMap(({ kind, agent }) => (kind === 'dispatch' && agent !== undefined ? [agent] : []))
    return { ...stand, live, held }
  } catch (error) {
    if (error instanceof FileShut) return endUnreadable(error.file)
    throw error
  }
}

/** What the call has read, or why it is refused. `kept` is the stage that goes on, whose commit stays. */
export async function findTarget($: EngineInterface, call: Call, stand: Stand, kept: SessionStage | null): Promise<Target | string> {
  const { item, span } = askedIn(call)
  try {
    if (stand.live.kind === 'review') {
      if (item !== undefined) return texts.itemInReview
      return span === undefined ? texts.spanMissing : await ofRange($, call, stand, span, kept)
    }
    if (span !== undefined) return texts.spanElsewhere
    return item === undefined ? await ofSession($, call, stand, kept) : await ofItem($, call, stand, item)
  } catch (error) {
    if (error instanceof FileShut) return nameFile(error.file)
    throw error
  }
}

/** Whether an open stage over all of the work is the one this call means: in a review it reads the same range. */
export async function isMeant($: EngineInterface, call: Call, { live }: Stand, stage: SessionStage): Promise<boolean> {
  if (live.kind !== 'review') return true
  const ends = await endsOf($, call, askedIn(call).span?.range ?? '')
  return ends?.base != null && (await isOfRange($, call.place.workspace, stage, { base: ends.base, commit: ends.tip }))
}

const isBuilt = ({ live }: Stand, item: PlannedItem): boolean =>
  live.kind === 'build' && live.session.branch !== null && goesIntoGit(item)

async function mergeBase($: EngineInterface, folder: string, one: string, other: string): Promise<string | null> {
  const found = await git($, folder, ['merge-base', one, other])
  return found === 'missing' || found.exitCode !== 0 ? null : found.stdout.trim()
}

/** Whether somebody has tried out all of this item, so that one flow of it can be tried again. */
const isTriedOut = ({ readings, plan }: Stand, id: string): boolean =>
  readings.some(({ stage, isReread }) => stage.stage === 'exercise' && !isReread && !plan.items?.some((one) => one.id === stage.item && one.id !== id && !isStage(one)))

/** The report of an agent's last round, or `null` where it has none. */
export async function lastReport($: EngineInterface, folder: string, { name, rounds = 1 }: Helper): Promise<Report | null> {
  const read = await readJson($, reportFile(folder, name, rounds), asReport)
  if (read.kind === 'unreadable') throw new Error(nameFile(read.file))
  return read.kind === 'found' ? read.value : null
}

/**
 * One item by itself. Work on it that has not landed counts before what landed of it, until somebody has read it and
 * something that landed waits for a reader too.
 */
async function ofItem($: EngineInterface, call: Call, stand: Stand, id: string): Promise<Target | string> {
  const { workspace } = call.place
  const { live, plan, helpers } = stand
  const { stage, flow } = askedIn(call)
  const { branch } = live.session
  const item = plan.items?.find((one) => one.id === id)
  if (item === undefined) return briefCallTexts.unknownItem(id)
  if (item.dropped !== undefined) return briefCallTexts.itemDropped(id, item.dropped)
  // Once a review went on to repairs, one can be recorded on the part it corrects.
  if (item.stage !== undefined && item.landed === undefined) return texts.isStage(id)
  if (branch === null || !isBuilt(stand, item)) return texts.inNoCommit(id)
  if (flow !== undefined && item.flows?.includes(flow) !== true) return texts.noFlow(id, flow, item.flows ?? [])
  if (flow !== undefined && !isTriedOut(stand, id)) return texts.notTriedOut(id)
  const read = flow === undefined ? item : { ...item, flows: [flow] }
  const isUse = stage === 'exercise'
  // What an agent built was read before it landed and the coordinator's own once it had, so of what has landed only that is
  // read alone which nobody has read yet.
  const landings = isUse ? landedHere(stand).filter((one) => one.item === id) : await landingsToRead($, call, stand, item)
  const own = { ...nothing, on: item, item: read, items: [read], isInCommit: true, isOnePart: isOneOfOnePart(plan, item, live.kind) }

  const writers = helpers.filter((one) => one.item === id && isWriter(one.job ?? ''))
  const open = writers.length === 0 ? [] : await unlandedWork($, call, live.work)
  const sentAt = ({ dispatchedAt = '' }: Helper): number => Date.parse(dispatchedAt) || 0
  const leftOf = new Map(open.map((one) => [one.agent, one]))
  const unlanded = writers.flatMap((one) => {
    const left = leftOf.get(one.name)
    return left !== undefined && (left.commit !== null || left.isUncommitted) ? [{ writer: one, left }] : []
  })
  unlanded.sort((one, other) => sentAt(other.writer) - sentAt(one.writer))
  const isRead = async ({ writer: { landCommits = [] }, left: { branch: on } }: (typeof unlanded)[number]): Promise<boolean> => {
    if (on === null) return false
    const gap = await gapOfBranch($, call, stand, { item, branch: on, landCommits })
    return gap === null || (gap.kind !== 'changed' && gap.stage === 'exercise')
  }
  // Two fixes of one item, each for a cause of its own, stand side by side, and what one of them waits for is not to be
  // hidden by the other: first what is ready and unread, then what landed, then what is not ready yet.
  const isReady = ({ left: { isRunning, isUncommitted } }: (typeof unlanded)[number]): boolean => !isRunning && !isUncommitted
  let chosen = isUse ? unlanded[0] : undefined
  if (!isUse) for (const one of unlanded.filter(isReady)) if (chosen === undefined && !(await isRead(one))) chosen = one
  if (chosen === undefined && landings.length === 0) chosen = unlanded.find((one) => !isReady(one)) ?? unlanded[0]
  if (chosen !== undefined) {
    const { writer, left } = chosen
    const { commit, tree } = left
    if (left.isRunning) return texts.stillWrites(writer.name)
    // Who reads in its tree would judge what does not land.
    if (left.isUncommitted || commit === null) return texts.uncommitted(writer.name)
    const report = await lastReport($, live.folder, writer)
    if (report === null) return texts.notReported(writer.name)
    const base = await mergeBase($, workspace, `refs/heads/${branch}`, commit)
    const span = await spanOf($, workspace, { base: base ?? commit, commit })
    const ran = 'unstructured' in report ? null : (report.checks ?? null)
    return {
      ...{ ...own, commit, base, tree: tree === null ? 'worktree' : null, writersTree: tree },
      ...{ changed: span.paths, changedLines: span.changedLines, pathsOf: new Map([[id, span.paths]]) },
      checks: { of: writer.name, ran },
    }
  }

  const commits = await newestFirst($, workspace, landings.map(({ commit }) => commit))
  const oldest = commits.at(-1)
  if (oldest === undefined) return texts.nothingOf(id)
  // The end of the branch, since the project's gate runs nowhere else.
  const [commit, base] = await Promise.all([`refs/heads/${branch}`, `${oldest}^`].map((one) => commitAt($, workspace, one)))
  if (typeof commit !== 'string' || typeof base !== 'string') throw new Error(`git knows no commit before ${oldest}`)
  const only = [...new Set(landings.flatMap(({ paths }) => paths))]
  const { paths } = await spanOf($, workspace, { base, commit, paths: only })
  const counts = stage === 'slice' ? await Promise.all(commits.map((one) => countCommit($, workspace, one))) : []
  return {
    ...{ ...own, commit, base, tree: 'worktree', only, changed: paths, pathsOf: new Map([[id, paths]]) },
    changedLines: counts.reduce((sum, count) => sum + count, 0),
  }
}

/** What landed of an item and is still to be read by itself, what a reader of it left unread included. */
async function landingsToRead($: EngineInterface, call: Call, stand: Stand, item: PlannedItem): ReturnType<typeof landingsAt> {
  const unread = await unreadLandings($, call, stand, item)
  const found = unread.filter(({ missing: { gap } }) => gap.kind === 'changed' || gap.stage !== 'exercise').flatMap(({ landings }) => landings)
  if (stand.live.session.way !== 'thorough') return found
  const open = stand.session.stages?.findLast((one) => one.stage === 'slice' && one.item === item.id && one.endedAt === undefined)
  if (open === undefined) return found
  const { items, unreadable: [shut] } = await leftUnread($, call, stand.live, open, (await lookAtReaders($, stand.live, open)).chains)
  if (shut !== undefined) throw new FileShut(shut)
  const left = items.length === 0 ? [] : await landingsAt($, call, stand, open)
  return [...found, ...left.filter((one) => !found.some(({ commit }) => commit === one.commit))]
}

/** All that the session changed, or where its result is in no commit the files that hold it. */
async function ofSession($: EngineInterface, call: Call, stand: Stand, kept: SessionStage | null): Promise<Target | string> {
  const { workspace } = call.place
  const { live, plan } = stand
  const { branch, beganAt } = live.session
  const parts = partsOf(plan, live.kind)
  const isOnePart = parts.some((one) => isOneOfOnePart(plan, one, live.kind))
  if (branch === null || !parts.some((one) => isBuilt(stand, one))) return ofResults($, call, stand, parts, isOnePart)

  if (beganAt === undefined) throw new Error('the record of the session names no commit it began at')
  const commit = kept?.commit ?? (await commitAt($, workspace, `refs/heads/${branch}`))
  if (commit === null) throw new Error(`git knows no branch ${branch}`)
  const landings: ReturnType<typeof landedHere>[number][] = []
  for (const one of landedHere(stand)) if (kept === null || (await isIn($, workspace, one.commit, commit))) landings.push(one)
  // What came to an item behind the commit is a repair, which whoever found the fault reads.
  const later: string[] = []
  for (const one of parts) if (kept !== null && !(await isHeldBy($, call, stand, one, commit))) later.push(one.id)
  const { paths: changed, changedLines } = await spanOf($, workspace, { base: beganAt, commit })
  const pathsOf = new Map(
    [...new Set(landings.map(({ item }) => item))].map((id) => {
      const own = landings.filter(({ item }) => item === id).flatMap(({ paths }) => paths)
      return [id, changed.filter((path) => own.includes(path))] as const
    }),
  )
  const items = parts.filter(({ id, landed }) => landed !== undefined && pathsOf.has(id))
  const beside = await findOutside($, call, stand, beganAt, commit)
  const base = live.session.base
  const isLarge = changedLines >= mostInPiece
  const theirs = isLarge && base !== null ? await broughtBy($, workspace, base, { beganAt, commit, changed, landings }) : new Set<string>()
  return {
    ...(isLarge ? { linesOf: await sizesOf($, workspace, { base: beganAt, commit }, changed.filter((path) => !theirs.has(path))) } : {}),
    ...(theirs.size > 0 && base !== null ? { brought: { count: theirs.size, branch: base } } : {}),
    ...{ ...nothing, on: { paths: [] }, items, commit, base: beganAt, tree: 'worktree', changed, changedLines, pathsOf },
    ...{ outside: [...beside.outside, ...beside.passed], isInCommit: true, isOnePart, later },
    // A study or a draft beside the code is in no commit, and what was built rests on it.
    studies: parts
      .filter((one) => !isBuilt(stand, one))
      .flatMap(({ id }) => acceptedOn(stand, id).map(({ name, round }) => reportPage(live.folder, name, round))),
    ahead: parts.filter((one) => isBuilt(stand, one) && one.landed === undefined && isOfSession(plan, one, live.session.name)).map(({ id }) => id),
  }
}

/** The lines of each of these paths that count for the size of a work. */
async function sizesOf(
  $: EngineInterface,
  workspace: string,
  { base, commit }: { readonly base: string; readonly commit: string },
  paths: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const counts = await countByPath($, workspace, base, commit)
  return new Map(paths.map((path) => [path, isLockFile(path) ? 0 : (counts.get(path) ?? 0)]))
}

/**
 * The changed files that came with the branch the work goes into: no item brought them, and they stand as they do at the newest
 * commit the session has of that branch. Where that commit holds a landing of the session, its own work went the other way, and
 * nothing tells the two apart.
 */
async function broughtBy(
  $: EngineInterface,
  workspace: string,
  branch: string,
  { beganAt, commit, changed, landings }: Readonly<{ beganAt: string; commit: string; changed: readonly string[]; landings: ReturnType<typeof landedHere> }>,
): Promise<ReadonlySet<string>> {
  const landed = new Set(landings.flatMap(({ paths }) => paths))
  const found = new Set<string>()
  for (const name of [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`]) {
    const met = await mergeBase($, workspace, name, commit)
    if (met === null || (await isIn($, workspace, met, beganAt))) continue
    const [first] = landings
    if (first !== undefined && (await isIn($, workspace, first.commit, met))) continue
    const own = new Set(await changedPaths($, workspace, met, commit))
    for (const path of changed) if (!own.has(path) && !landed.has(path)) found.add(path)
  }
  return found
}

/** A path as a report can name one, in the letters of any language: in backticks, where a line may follow, or as a word. */
const named =
  /`([^`\n]+?\.[\p{L}\p{M}\p{N}_]+)(?::\d+(?:-\d+)?)?`|(?<![\p{L}\p{M}\p{N}_`/\\.:-])((?:[A-Za-z]:)?[\p{L}\p{M}\p{N}_.~/\\-]*[/\\][\p{L}\p{M}\p{N}_./\\-]*\.[\p{L}\p{M}\p{N}_]+)/gu

/** The last round of each agent of this session on this item whose report was accepted. */
const acceptedOn = ({ live, helpers, log }: Stand, id: string): readonly { readonly name: string; readonly round: number }[] =>
  helpers
    .filter((one) => one.item === id && one.session === live.session.name)
    .flatMap(({ name }) => {
      const judged = log.filter((line) => isOfKind(line, 'judged')).findLast((line) => line.agent === name)
      return judged?.verdict === 'accepted' ? [{ name, round: judged.round }] : []
    })

/**
 * Whether a report only rests on this file of the project: Git holds it as it was when the session began, so nothing of the
 * result is in it.
 */
async function cited($: EngineInterface, workspace: string, beganAt: string | undefined): Promise<(path: string) => Promise<boolean>> {
  if ((await historyOf($, workspace)).git !== 'yes') return () => Promise.resolve(false)
  return async (path) => {
    if (!liesIn(path, workspace)) return false
    const own = ['--', path.slice(workspace.length + 1)]
    const tracked = await ask($, workspace, ['--literal-pathspecs', 'ls-files', '-z', ...own], 'throws')
    const changes = ['--literal-pathspecs', 'status', '--porcelain', '-z', '-uall', '--no-renames', ...own]
    if (tracked === '' || (await ask($, workspace, changes, 'throws')) !== '') return false
    return beganAt === undefined || (await changedPaths($, workspace, beganAt, 'HEAD', own.slice(1))).length === 0
  }
}

/**
 * Whether a file may hold what is nobody's to copy: one outside the project and the work, one for keys and passwords by its
 * name, or one that the person's rules keep from being read. A question that fails counts as a yes.
 */
async function isPrivate($: EngineInterface, path: string, folders: readonly string[]): Promise<boolean> {
  if (!folders.some((folder) => liesIn(path, folder)) || isPrivateName(path) || /\.key$/i.test(path)) return true
  return (await ruleFor($, 'read', path).catch(() => 'deny')) !== null
}

/**
 * The result of a work that is in no commit: for each item the last accepted report of who worked on it, whose own page is a
 * part of it, and each file that report or the item names.
 */
async function ofResults(
  $: EngineInterface,
  call: Call,
  stand: Stand,
  parts: readonly PlannedItem[],
  isOnePart: boolean,
): Promise<Target | string> {
  const { workspace } = call.place
  const { live, helpers } = stand
  const pages: string[] = []
  const words = new Set<string>()
  const items: PlannedItem[] = []
  for (const { item } of await findResults($, call, stand)) {
    items.push(item)
    for (const path of item.paths) words.add(path)
    // What the coordinator wrote itself stands where the plan says, and nobody reports on it.
    const accepted = acceptedOn(stand, item.id)
    for (const { name, round } of accepted) {
      pages.push(reportPage(live.folder, name, round))
      const report = await readJson($, reportFile(live.folder, name, round), asReport)
      if (report.kind === 'unreadable') return nameFile(report.file)
      if (report.kind === 'missing' || 'unstructured' in report.value) continue
      const { summary, done } = report.value
      for (const text of [summary, ...done.map(({ what }) => what)]) {
        for (const [, quoted, plain = ''] of text.matchAll(named)) if (!(quoted ?? plain).includes('://')) words.add(quoted ?? plain)
      }
    }
  }
  const isSent = ({ id }: PlannedItem): boolean => helpers.some((one) => one.item === id && one.session === live.session.name)
  if (items.length === 0) {
    if (parts.some(isSent)) return texts.nothingJudged
    const plan = await readJson($, planFile(live.folder), asPlan)
    return plan.kind === 'missing' && isSimple(live, null) ? texts.noPlan : texts.nothingNamed
  }
  const found: string[] = []
  const lost: string[] = []
  const left: string[] = []
  const planned = new Set(items.flatMap(({ paths }) => paths))
  const isUnchanged = await cited($, workspace, live.session.beganAt)
  for (const word of words) {
    const path = await spellOrNull($, /^(?:\/|[A-Za-z]:)/.test(word) ? word : `${workspace}/${word}`)
    const stat = path === null ? null : await reach($, path, $.fs.stat(path))
    if (path === null || stat?.kind !== 'found' || stat.value.kind !== 'file') lost.push(word)
    else if (!planned.has(word) && (await isUnchanged(path))) left.push(word)
    else if (await isPrivate($, path, [workspace, live.folder])) left.push(word)
    else found.push(path)
  }
  const results = [...new Set([...pages, ...found])]
  if (results.length === 0) return texts.nothingNamed
  // By its files a result has a reader of code or none, each by its path from the project's folder where it lies there.
  const changed = results.map((path) => (path.startsWith(`${workspace}/`) ? path.slice(workspace.length + 1) : path))
  return {
    ...{ ...nothing, on: { paths: [] }, items, commit: null, base: null, tree: 'copy', isInCommit: false, isOnePart },
    ...{ results, lost, left, changed },
  }
}

/** Where a range begins and where it ends, or `null` where git finds no commits by it. A branch that went on beside the change is no part of it. */
async function endsOf(
  $: EngineInterface,
  { place: { workspace } }: Call,
  range: string,
): Promise<{ readonly base: string | null; readonly tip: string } | null> {
  const [, from = '', to = ''] = /^(.*?)\.{2,3}(.*)$/s.exec(range) ?? []
  if (from === '' && to === '') return null
  const [begins, tip] = await Promise.all(
    [from, to].map((one) => commitAt($, workspace, `${one === '' ? 'HEAD' : one}^{commit}`)),
  )
  if (typeof begins !== 'string' || typeof tip !== 'string') return null
  return { base: await mergeBase($, workspace, begins, tip), tip }
}

/** A range that stands already: one part of it for a slice, and all of it for the stages behind. */
async function ofRange(
  $: EngineInterface,
  call: Call,
  stand: Stand,
  { range, paths: given = [], face, flows }: NonNullable<Asked['span']>,
  kept: SessionStage | null,
): Promise<Target | string> {
  const { workspace } = call.place
  const { plan, live } = stand
  const { stage } = askedIn(call)
  const ends = await endsOf($, call, range)
  if (ends === null) return texts.noRange(range)
  const base = kept?.base ?? ends.base
  if (base === null) return texts.noStart(range)
  const commit = kept?.commit ?? ends.tip
  const all = await spanOf($, workspace, { base, commit })
  if (all.paths.length === 0) return texts.emptyRange(range)
  const shared = { ...nothing, commit, base, tree: 'worktree', isInCommit: true, later: commit === ends.tip ? [] : [texts.newer(range)] } as const

  // A work can review one range after the other, and each has parts of its own.
  const cuts = await partsIn($, call, stand, { base, commit: ends.tip })
  const parts = cuts.map(({ part }) => part)
  if (stage === 'slice') {
    const only = given.map((path) => path.replaceAll('\\', '/').replace(/^\.\/|\/$/g, ''))
    const strange = only.filter((path) => !all.paths.some((one) => one === path || one.startsWith(`${path}/`)))
    if (strange.length > 0) return texts.notInRange(strange, range)
    const { paths, changedLines } = only.length === 0 ? all : await spanOf($, workspace, { base, commit, paths: only })
    const replaced: PlannedItem[] = []
    for (const part of parts) {
      const files = all.paths.filter((path) => part.paths.includes(path))
      const both = files.filter((path) => paths.includes(path))
      if (both.length > 0 && both.length < files.length) return texts.sharedFile(part.id, both)
      if (both.length > 0) replaced.push(part)
    }
    const isOnePart = paths.length === all.paths.length
    // It stands for each item of the plan whose paths it holds, and the whole range for each that it changes a file of.
    const isTouched = (one: PlannedItem): boolean => !isStage(one) && all.paths.some((path) => isDeclared(one, path))
    const named = isOnePart ? partsOf(plan, live.kind).filter(isTouched).flatMap((one) => one.paths) : only
    // A part that is read anew stays what it was said to be.
    const isFace = face ?? replaced.some((one) => one.face === true)
    const on = flows ?? replaced.flatMap((one) => one.flows ?? [])
    return {
      ...{ ...shared, only, changed: paths, changedLines, isOnePart, replaces: replaced.map(({ id }) => id) },
      on: { paths: [...new Set([...paths, ...named])], ...(isFace ? { face: true } : {}), ...(on.length === 0 ? {} : { flows: [...new Set(on)] }) },
    }
  }
  if (parts.length === 0) return texts.noParts
  // The commit of a stage that somebody reads at stays, whatever came since.
  for (const { part, cut } of kept === null ? cuts : []) {
    const moved = await movedSince($, call, stand, { part, cut }, { base, commit })
    if (moved.length > 0) return texts.movedOn(part.id, moved)
  }
  const whole: Range = { base, commit, parts }
  const { outside, isOnePart } = await readRange($, call, whole)
  return {
    ...(all.changedLines < mostInPiece ? {} : { linesOf: await sizesOf($, workspace, { base, commit }, all.paths) }),
    ...{ ...shared, on: { paths: [] }, items: parts, changed: all.paths, changedLines: all.changedLines, isOnePart, outside },
    // Nothing lands here, so the one part is used by itself where it is used at all.
    item: stage === 'exercise' && isOnePart ? (parts[0] ?? null) : null,
    pathsOf: new Map(parts.map(({ id, paths }) => [id, paths])),
  }
}

/**
 * Why nobody may read the coordinator's own change to an item yet, or `null`: whoever made it has used it first, once as a
 * person would and once wrongly. A text has no use, but one that a program opens is looked at once, since its source does
 * not show how it looks. An item without a requirement has nowhere to keep one.
 */
export function unusedRefusal(stand: Stand, { item, changed, checks }: Target): string | null {
  const { id = '', landed, requirements = [] } = item ?? {}
  const isOwn = landedHere(stand).some(({ agent, commit }) => agent === null && commit === landed)
  if (checks !== undefined || landed === undefined || !isOwn || requirements.length === 0) return null
  const isLook = changed.every(isReaderText)
  const least = !isLook ? 2 : changed.some(needsShell) ? 1 : 0
  // One use may stand on several requirements, and what was used before the change was merged anew counts no more.
  const uses = (stand.plan.requirements ?? [])
    .filter((one) => requirements.includes(one.id))
    .flatMap(({ evidence = [] }) => evidence)
    .filter(({ kind, landing }) => kind === 'driven' && landing === landed)
  const count = new Set(uses.map(({ what, result }) => JSON.stringify([what, result]))).size
  return count < least ? texts.unused(id, landed, count, isLook) : null
}

/** Why nobody may read this yet, or `null`: what a tool reports comes before the judgement of a reader. */
export async function gateRefusal($: EngineInterface, call: Call, { live }: Stand, target: Target): Promise<string | null> {
  const { commit, checks } = target
  if (checks !== undefined) {
    if (checks.ran === null) return texts.noChecks(checks.of)
    // A check may be named once for each run, and the last one is that of the finished work.
    const last = new Map(checks.ran.map(({ check, exitCode }) => [check, exitCode]))
    const red = [...last].find(([, exitCode]) => exitCode !== 0)
    return red === undefined ? null : texts.checkFailed(checks.of, ...red)
  }
  if (commit === null) return null
  const stand = await gateStand($, call, { folder: live.folder, kind: live.kind, commit })
  switch (stand.kind) {
    case 'notAsked':
    case 'passed':
      return null
    case 'failed':
      return texts.gateFailed(stand.command, stand.exitCode, commit)
    case 'due':
      return texts.gateDue(stand.commands, commit)
    case 'unsure':
      return texts.gateUnsure(stand.told)
  }
}
