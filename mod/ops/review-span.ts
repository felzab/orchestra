// What a call of `review` has read: the branch of a writer, a change of the coordinator's own, what the session changed, a
// range of commits that stands already, or files in no commit.
import type { EngineInterface } from 'claude-code'
import { findJob } from '../core/jobs.ts'
import { lineOf } from '../core/order.ts'
import { isReaderText } from '../core/pages.ts'
import { liesIn } from '../core/places.ts'
import { agentsFolder, logFolder, planFile, reportFile, reportPage, workFile } from '../core/paths.ts'
import { isOneOfOnePart, isStage, partsOf, type ReadersAsked } from '../core/readers.ts'
import {
  asHelper,
  asLogLine,
  asPlan,
  asReport,
  asWork,
  type Helper,
  isOfKind,
  type LogLine,
  type Plan,
  type PlannedItem,
  type Report,
  type SessionStage,
  type Work,
} from '../core/records.ts'
import type { Call, Outcome } from '../core/types.ts'
import { changedPaths, countCommit } from '../io/changed-count.ts'
import { settingsPath } from '../io/config.ts'
import { ruleFor } from '../io/deny-rules.ts'
import { spanOf } from '../io/frozen-copy.ts'
import { ask, commitAt, git, isIn } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import type { Live } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { reach, readEntries, readJson, readLines } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { endUnreadable, nameFile } from '../io/work.ts'
import { spellOrNull } from '../io/workspace.ts'
import { briefCallTexts } from '../text/brief.ts'
import { reviewAnswers as texts } from '../text/review-orders.ts'
import { gateStand } from './gate-stand.ts'
import { readMade } from './land-direct.ts'
import { isStanding, type Landed, landingsIn, newestFirst, undosIn } from './undo-parts.ts'

/** The files of the work as the call read them. */
export interface Stand {
  readonly live: Live
  readonly work: Work
  readonly plan: Plan
  readonly helpers: readonly Helper[]
  readonly log: readonly LogLine[]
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

export async function readStand($: EngineInterface, call: Call, live: Live): Promise<Stand | Outcome> {
  const { folder } = live
  const [work, plan, agents, log, open] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    readOpen($, call),
  ])
  const shut = [work, plan].flatMap((one) => (one.kind === 'unreadable' ? [one.file] : []))
  const [first] = [...shut, ...agents.unreadable, ...log.unreadable]
  if (first !== undefined) return endUnreadable(first)
  if (work.kind !== 'found') return { kind: 'failed', text: texts.noSession }
  return {
    ...{ live, work: work.value, helpers: agents.items.map(({ value }) => value), log: log.items },
    plan: plan.kind === 'found' ? plan.value : { format: 1, sessions: [] },
    held: open.items.flatMap(({ kind, agent }) => (kind === 'dispatch' && agent !== undefined ? [agent] : [])),
  }
}

/** What the call has read, or why it is refused. `kept` is the stage that goes on, whose commit stays. */
export function findTarget($: EngineInterface, call: Call, stand: Stand, kept: SessionStage | null): Promise<Target | string> {
  const { item, span } = askedIn(call)
  if (stand.live.kind === 'review') {
    if (item !== undefined) return Promise.resolve(texts.itemInReview)
    return span === undefined ? Promise.resolve(texts.spanMissing) : ofRange($, call, stand, span, kept)
  }
  if (span !== undefined) return Promise.resolve(texts.spanElsewhere)
  return item === undefined ? ofSession($, call, stand, kept) : ofItem($, call, stand, item)
}

const isWriter = ({ job }: Helper): boolean => {
  const found = findJob(job ?? '')
  return found.kind === 'job' && found.type === 'writer'
}
const isBuilt = ({ live }: Stand, { paths }: PlannedItem): boolean =>
  live.kind === 'build' && live.session.branch !== null && paths.length > 0

async function mergeBase($: EngineInterface, folder: string, one: string, other: string): Promise<string | null> {
  const found = await git($, folder, ['merge-base', one, other])
  return found === 'missing' || found.exitCode !== 0 ? null : found.stdout.trim()
}

/** The landings of this session that stand, each of an item. */
const landedHere = ({ log, live }: Stand): readonly (Landed & { readonly item: string })[] => {
  const undos = undosIn(log)
  return landingsIn(log).flatMap((one) =>
    one.item !== null && one.session === live.session.name && isStanding(undos, one.commit) ? [{ ...one, item: one.item }] : [],
  )
}

/**
 * Who has read this item by itself and reported: those whom a stage of the work names, and whoever took one's reading up. A
 * reader whom no stage names counts for nobody, neither here nor at the end of the session.
 */
export function readersOf(
  { work, helpers }: Pick<Stand, 'work' | 'helpers'>,
  id: string,
): readonly (Helper & { readonly line: readonly string[] })[] {
  const names = work.sessions
    .flatMap(({ stages = [] }) => stages)
    .flatMap(({ stage, item, readers }) => (stage === 'slice' && item === id ? readers : []))
  const all = helpers.map(({ name, succeeds = null }) => ({ name, succeeds }))
  return helpers
    .map((one) => ({ ...one, line: lineOf(all, one.name) }))
    .filter(({ report, line }) => report !== null && line.some((one) => names.includes(one)))
}

/** Whether somebody read what this landing brought: at a commit that holds it, or on its writer's branch as it landed. */
async function isLandingRead(
  $: EngineInterface,
  { place: { workspace } }: Call,
  stand: Stand,
  { commit, item }: Landed,
): Promise<boolean> {
  const reported = readersOf(stand, item ?? '')
  const tip = await commitAt($, workspace, `${commit}^2`)
  for (const { stage, item: of, commit: read, readers } of stand.work.sessions.flatMap(({ stages = [] }) => stages)) {
    if (stage !== 'slice' || of !== item || read === null || !reported.some(({ line }) => line.some((one) => readers.includes(one)))) continue
    if (read === tip || (await isIn($, workspace, commit, read, 'no'))) return true
  }
  return false
}

/** The report of an agent's last round, or `null` where it has none. */
export async function lastReport($: EngineInterface, folder: string, { name, rounds = 1 }: Helper): Promise<Report | null> {
  const read = await readJson($, reportFile(folder, name, rounds), asReport)
  if (read.kind === 'unreadable') throw new Error(nameFile(read.file))
  return read.kind === 'found' ? read.value : null
}

/** One item by itself. A repair on it that has not landed counts before what landed of it, whoever had built that. */
async function ofItem($: EngineInterface, call: Call, stand: Stand, id: string): Promise<Target | string> {
  const { workspace } = call.place
  const { live, plan, helpers } = stand
  const { stage, flow } = askedIn(call)
  const { branch } = live.session
  const item = plan.items?.find((one) => one.id === id)
  if (item === undefined) return briefCallTexts.unknownItem(id)
  if (item.dropped !== undefined) return briefCallTexts.itemDropped(id, item.dropped)
  if (item.stage !== undefined) return texts.isStage(id)
  if (branch === null || !isBuilt(stand, item)) return texts.inNoCommit(id)
  if (flow !== undefined && item.flows?.includes(flow) !== true) return texts.noFlow(id, flow, item.flows ?? [])
  const read = flow === undefined ? item : { ...item, flows: [flow] }
  const own = { ...nothing, on: item, item: read, items: [read], isInCommit: true, isOnePart: isOneOfOnePart(plan, item, live.kind) }

  const writers = helpers.filter((one) => one.item === id && isWriter(one))
  const open = writers.length === 0 ? [] : await unlandedWork($, call, live.work)
  const sentAt = ({ dispatchedAt = '' }: Helper): number => Date.parse(dispatchedAt) || 0
  const leftOf = new Map(open.map((one) => [one.agent, one]))
  const [writer] = writers
    .filter(({ name }) => (leftOf.get(name)?.commit ?? null) !== null || leftOf.get(name)?.isUncommitted === true)
    .sort((one, other) => sentAt(other) - sentAt(one))
  const left = leftOf.get(writer?.name ?? '')
  if (writer !== undefined && left !== undefined) {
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

  // A writer's work was read before it landed, so of what has landed only the coordinator's own is read alone, but where
  // nobody has read what landed, as at a level that sends out no reader and was raised since.
  const landings: Landed[] = []
  for (const one of landedHere(stand)) {
    if (one.item !== id) continue
    if (stage === 'exercise' || one.agent === null || !(await isLandingRead($, call, stand, one))) landings.push(one)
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

/** All that the session changed, or where its result is in no commit the files that hold it. */
async function ofSession($: EngineInterface, call: Call, stand: Stand, kept: SessionStage | null): Promise<Target | string> {
  const { workspace } = call.place
  const { live, plan, log } = stand
  const { branch, beganAt } = live.session
  const parts = partsOf(plan, live.kind)
  const isOnePart = parts.some((one) => isOneOfOnePart(plan, one, live.kind))
  if (branch === null || !parts.some((one) => isBuilt(stand, one))) return ofResults($, call, stand, parts, isOnePart)

  if (beganAt === undefined) throw new Error('the record of the session names no commit it began at')
  const commit = kept?.commit ?? (await commitAt($, workspace, `refs/heads/${branch}`))
  if (commit === null) throw new Error(`git knows no branch ${branch}`)
  const landings: (Landed & { readonly item: string })[] = []
  const later = new Set<string>()
  for (const one of landedHere(stand)) {
    if (kept === null || (await isIn($, workspace, one.commit, commit))) landings.push(one)
    else later.add(one.item)
  }
  const { paths: changed, changedLines } = await spanOf($, workspace, { base: beganAt, commit })
  const pathsOf = new Map(
    [...new Set(landings.map(({ item }) => item))].map((id) => {
      const own = landings.filter(({ item }) => item === id).flatMap(({ paths }) => paths)
      return [id, changed.filter((path) => own.includes(path))] as const
    }),
  )
  const items = parts.filter(({ id, landed }) => landed !== undefined && pathsOf.has(id))
  const undos = undosIn(log)
  const { unrecorded } = await readMade($, call, { beganAt, branch, landings: landingsIn(log), undos })
  // A branch that was merged by hand is in no landing, whoever's files it touched.
  const merges = await ask($, workspace, ['rev-list', '--first-parent', '--merges', `${beganAt}..${commit}`], 'throws')
  const named = new Set([...landingsIn(log).map((one) => one.commit), ...undos.map(({ revert }) => revert)])
  const byHand = [...unrecorded.map(({ id }) => id), ...merges.split('\n').filter((id) => id !== '' && !named.has(id))]
  const strays = (await Promise.all(byHand.map((id) => changedPaths($, workspace, `${id}^`, id)))).flat()
  // What came in by a merge is in no landing either.
  const held = landings.flatMap(({ paths }) => paths)
  const outside = changed.filter((path) => strays.includes(path) || !held.includes(path))
  // The program itself writes the project's settings, on the person's word, so they alone call nobody.
  const settings = settingsPath(call, 'project').slice(workspace.length + 1)
  return {
    ...{ ...nothing, on: { paths: [] }, items, commit, base: beganAt, tree: 'worktree', changed, changedLines, pathsOf },
    ...{ outside: outside.every((path) => path === settings) ? [] : outside, isInCommit: true, isOnePart, later: [...later] },
    // A study beside the code is in no commit, and what was built rests on it.
    studies: parts
      .filter((one) => !isBuilt(stand, one))
      .flatMap(({ id }) => acceptedOn(stand, id).map(({ name, round }) => reportPage(live.folder, name, round))),
    ahead: parts.filter((one) => isBuilt(stand, one) && one.landed === undefined && isOfSession(stand, one)).map(({ id }) => id),
  }
}

/** Whether the item is this session's: one of its requirements is, or none names a session. */
function isOfSession({ plan, live }: Stand, { requirements }: PlannedItem): boolean {
  const owners = (plan.requirements ?? []).filter(({ id }) => requirements.includes(id)).flatMap(({ session }) => session ?? [])
  return owners.length === 0 || owners.includes(live.session.name)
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

/** Whether a report only rests on this file of the project: Git holds it as it is, so nothing of the result is in it. */
async function cited($: EngineInterface, workspace: string): Promise<(path: string) => Promise<boolean>> {
  if ((await historyOf($, workspace)).git !== 'yes') return () => Promise.resolve(false)
  return async (path) => {
    if (!liesIn(path, workspace)) return false
    const own = ['--', path.slice(workspace.length + 1)]
    const tracked = await ask($, workspace, ['--literal-pathspecs', 'ls-files', '-z', ...own], 'throws')
    const changes = ['--literal-pathspecs', 'status', '--porcelain', '-z', '-uall', '--no-renames', ...own]
    return tracked !== '' && (await ask($, workspace, changes, 'throws')) === ''
  }
}

/**
 * Whether a file may hold what is nobody's to copy: one outside the project and the work, one for keys and passwords by its
 * name, or one that the person's rules keep from being read. A question that fails counts as a yes.
 */
async function isPrivate($: EngineInterface, path: string, folders: readonly string[]): Promise<boolean> {
  if (!folders.some((folder) => liesIn(path, folder)) || /\/\.env[^/]*$/i.test(path)) return true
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
  const isSent = ({ id }: PlannedItem): boolean => helpers.some((one) => one.item === id && one.session === live.session.name)
  for (const item of parts) {
    // What the coordinator wrote itself stands where the plan says, and nobody reports on it.
    if (!isSent(item) && item.paths.length > 0) {
      items.push(item)
      for (const path of item.paths) words.add(path)
      continue
    }
    const accepted = acceptedOn(stand, item.id)
    if (accepted.length === 0) continue
    items.push(item)
    for (const path of item.paths) words.add(path)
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
  if (items.length === 0) return parts.some(isSent) ? texts.nothingJudged : texts.nothingNamed
  const found: string[] = []
  const lost: string[] = []
  const left: string[] = []
  const planned = new Set(items.flatMap(({ paths }) => paths))
  const isUnchanged = await cited($, workspace)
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

/** A range that stands already: one part of it for a slice, and all of it for the stages behind. */
async function ofRange(
  $: EngineInterface,
  call: Call,
  { plan, live }: Stand,
  { range, paths: given = [], face, flows }: NonNullable<Asked['span']>,
  kept: SessionStage | null,
): Promise<Target | string> {
  const { workspace } = call.place
  const { stage } = askedIn(call)
  const [, from = '', to = ''] = /^(.*?)\.{2,3}(.*)$/s.exec(range) ?? []
  if (from === '' && to === '') return texts.noRange(range)
  const [begins, tip] = await Promise.all(
    [from, to].map((one) => commitAt($, workspace, `${one === '' ? 'HEAD' : one}^{commit}`)),
  )
  if (typeof begins !== 'string' || typeof tip !== 'string') return texts.noRange(range)
  // A branch that went on beside the change is no part of it.
  const base = kept?.base ?? (await mergeBase($, workspace, begins, tip))
  if (base === null) return texts.noStart(range)
  const commit = kept?.commit ?? tip
  const all = await spanOf($, workspace, { base, commit })
  if (all.paths.length === 0) return texts.emptyRange(range)
  const shared = { ...nothing, commit, base, tree: 'worktree', isInCommit: true, later: commit === tip ? [] : [texts.newer(range)] } as const

  // A work can review one range after the other, and each has parts of its own.
  const read = new Map((live.session.stages ?? []).filter((one) => one.stage === 'slice').map((one) => [one.item, one]))
  const parts = (plan.items ?? []).filter(
    (one) => one.stage === 'slice' && one.dropped === undefined && (read.get(one.id)?.base ?? base) === base,
  )
  if (stage === 'slice') {
    const only = given.map((path) => path.replaceAll('\\', '/').replace(/^\.\/|\/$/g, ''))
    const strange = only.filter((path) => !all.paths.some((one) => one === path || one.startsWith(`${path}/`)))
    if (strange.length > 0) return texts.notInRange(strange, range)
    const { paths, changedLines } = only.length === 0 ? all : await spanOf($, workspace, { base, commit, paths: only })
    const replaces: string[] = []
    for (const part of parts) {
      const files = all.paths.filter((path) => part.paths.includes(path))
      const both = files.filter((path) => paths.includes(path))
      if (both.length > 0 && both.length < files.length) return texts.sharedFile(part.id, both)
      if (both.length > 0) replaces.push(part.id)
    }
    const isOnePart = paths.length === all.paths.length
    // It stands for each item of the plan whose paths it holds, and the whole range for all of them.
    const named = isOnePart ? partsOf(plan, live.kind).filter((one) => !isStage(one)).flatMap((one) => one.paths) : only
    return {
      ...{ ...shared, only, changed: paths, changedLines, isOnePart, replaces },
      on: { paths: [...new Set([...paths, ...named])], ...(face === true ? { face } : {}), ...(flows === undefined ? {} : { flows: [...new Set(flows)] }) },
    }
  }
  if (parts.length === 0) return texts.noParts
  for (const { id, paths } of parts) {
    const seen = read.get(id)?.commit ?? commit
    const moved = seen === commit ? [] : await changedPaths($, workspace, seen, commit, paths)
    if (moved.length > 0) return texts.movedOn(id, moved)
  }
  const isOnePart = parts.length === 1 && partsOf(plan, live.kind).every(isStage)
  return {
    ...{ ...shared, on: { paths: [] }, items: parts, changed: all.paths, changedLines: all.changedLines, isOnePart },
    // Nothing lands here, so the one part is used by itself where it is used at all.
    item: stage === 'exercise' && isOnePart ? (parts[0] ?? null) : null,
    outside: all.paths.filter((path) => !parts.some(({ paths }) => paths.includes(path))),
    pathsOf: new Map(parts.map(({ id, paths }) => [id, paths])),
  }
}

/**
 * Why nobody may read the coordinator's own change to an item yet, or `null`: whoever made it has used it first, once as a
 * person would and once wrongly. A text has no use, and an item without a requirement has nowhere to keep one.
 */
export function unusedRefusal(stand: Stand, { item, changed, checks }: Target): string | null {
  const { id = '', landed, requirements = [] } = item ?? {}
  const isOwn = landedHere(stand).some(({ agent, commit }) => agent === null && commit === landed)
  if (checks !== undefined || landed === undefined || !isOwn || requirements.length === 0 || changed.every(isReaderText)) return null
  // One use may stand on several requirements, and what was used before the change was merged anew counts no more.
  const uses = (stand.plan.requirements ?? [])
    .filter((one) => requirements.includes(one.id))
    .flatMap(({ evidence = [] }) => evidence)
    .filter(({ kind, landing }) => kind === 'driven' && landing === landed)
  const count = new Set(uses.map(({ what, result }) => JSON.stringify([what, result]))).size
  return count < 2 ? texts.unused(id, landed, count) : null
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
