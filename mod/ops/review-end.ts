// Closes a stage of the review: what its readers read goes once each of them has been judged.
import type { EngineInterface } from 'claude-code'
import { isAccepted } from '../core/covered.ts'
import { findUnjudged } from '../core/due.ts'
import { lineOf, readFacts } from '../core/order.ts'
import { agentsFolder, briefFile, logFolder, planFile, reportFile, reportsFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asReport, isOfKind, type LogLine, type SessionStage } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Outcome, Unreadable } from '../core/types.ts'
import { findRunning, readOrders, recordFile } from '../io/agents.ts'
import { changeStage, folderOf, nameOf } from '../io/frozen-copy.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { isIn } from '../io/git.ts'
import { closeEntry, readOpen } from '../io/ledger.ts'
import { findRanges, isOfRange, isSameReading, rangeOf, readRange, withSpan } from '../io/readings.ts'
import { removeTree } from '../io/remove-tree.ts'
import { reach, readEntries, readJson, readLines, removeFile } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { endUnreadable, endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { naming } from '../text/covered.ts'
import { frozenTexts as texts, stageSteps } from '../text/frozen-copy.ts'
import { findOutside } from './end-review.ts'
import { landedHere, landingsAt } from './landing-reading.ts'
import { undosIn } from './undo-parts.ts'

export async function endStage($: EngineInterface, call: Call): Promise<Outcome> {
  const { stage: kind, item = null } = call.input as { readonly stage: string; readonly item?: string }
  const live = await step(stageSteps.look, () => findLiveSession($, call))
  if (live === null) return { kind: 'failed', text: texts.noSession }
  const isMeant = ({ stage, item: own, endedAt }: SessionStage): boolean =>
    stage === kind && endedAt === undefined && (item === null || own === item)
  const open = (live.session.stages ?? []).filter(isMeant)
  if (open.length === 0) return ran([texts.noneOpen(kind, item)])
  const said: string[] = []
  let isLeft = false
  for (const stage of open) {
    const name = nameOf(stage)
    const { whys, isUnsent } = await step(stageSteps.look, () => whyOpen($, call, live, stage))
    if (isUnsent) {
      const left = await step(stageSteps.clear, () => clearOrders($, call, live.folder, stage, []))
      if (left !== null) return left
      said.push(texts.nobodyWent(name))
    } else if (whys.length > 0) {
      said.push(texts.staysOpen(name, whys))
      isLeft = true
      continue
    }
    const tree = stage.tree === 'worktree' ? `${folderOf(call, live, stage)}/tree` : null
    const removed =
      tree === null ? null : await step(stageSteps.remove, () => removeTree($, call, { path: tree }, 'read'))
    // It throws nothing itself, also where Claude Code has given up on the call.
    call.signal.throwIfAborted()
    const left = removed?.kind === 'kept' ? removed : null
    if (left !== null && !left.isOffList) {
      said.push(texts.staysOpen(name, [left.why]))
      isLeft = true
      continue
    }
    // Behind the removal, so that a call cut off in between is made again.
    const endedAt = timeAt(await $.clock.now())
    const write = () => changeStage($, call, live, stage, (old) => ({ ...old, endedAt }))
    const unwritten = endUnwritten(await step(stageSteps.record, write))
    if (unwritten !== null) return { kind: 'failed', text: ran([...said, unwritten.text]).text }
    said.push(left === null ? texts.closed(name, tree) : `${texts.closedName(name)} ${left.why}`)
  }
  return { ...ran(said), kind: isLeft ? 'failed' : 'ran' }
}

async function whyOpen(
  $: EngineInterface,
  call: Call,
  live: Live,
  stage: SessionStage,
): Promise<{ readonly whys: readonly string[]; readonly isUnsent: boolean }> {
  const { out, unjudged, unreadable, chains, hasBegun } = await lookAtReaders($, live, stage)
  if (unreadable.length > 0) return { whys: unreadable.map(nameFile), isUnsent: false }
  if (!hasBegun) return { whys: [], isUnsent: true }
  const unread = await leftUnread($, call, live, stage, chains)
  call.signal.throwIfAborted()
  const whys = [
    ...(out.length === 0 ? [] : [texts.notReported(out)]),
    ...(unjudged.length === 0 ? [] : [texts.notJudged(unjudged)]),
    ...(unread.items.length === 0 ? [] : [texts.notRead(stage.stage, unread.items, await namesFor($, call, live, stage))]),
    ...unread.unreadable.map(nameFile),
  ]
  return { whys, isUnsent: false }
}

/** What the call that has the rest of a stage read names beside the stage. */
async function namesFor($: EngineInterface, call: Call, { folder, session, kind }: Live, stage: SessionStage): Promise<string> {
  const { base, commit } = stage
  if (kind !== 'review' || base === null || commit === null) return stage.stage === 'slice' ? naming({ item: stage.item }) : ''
  const plan = await readJson($, planFile(folder), asPlan)
  const item = plan.kind === 'found' && stage.stage === 'slice' ? plan.value.items?.find(({ id }) => id === stage.item) : undefined
  if (plan.kind !== 'found') return naming({ item: null, span: { range: rangeOf({ base, commit }) } })
  if (item === undefined) {
    // The range as its parts were read last, since the call finds them by it.
    const ranges = await findRanges($, call, { plan: plan.value, session })
    let range = { base, commit }
    for (const one of ranges.toReversed()) if (await isOfRange($, call.place.workspace, stage, one)) range = one
    return naming({ item: null, span: { range: rangeOf(range) } })
  }
  const gap = { kind: 'unread', item: item.id, stage: 'slice' } as const
  return naming(await withSpan($, call, { plan: plan.value, session, work: { kind } }, { gap, item, commit }))
}

/**
 * What the readers of a stage left that somebody is still to be sent to: at `thorough`, and of the last reading. What a
 * reading that was ordered for such a rest leaves in its turn is asked of nobody, and the closing message names it alone.
 */
export async function leftUnread(
  $: EngineInterface,
  call: Call,
  live: Live,
  stage: SessionStage,
  chains: Readers['chains'],
): Promise<Unread> {
  const { folder, session } = live
  if (session.way !== 'thorough' && stage.stage !== 'final') return nothing
  const unread = await stillUnread($, call, live, stage, await findUnread($, folder, stage, chains))
  if (unread.items.length === 0 || stage.stage !== 'slice') return unread
  const before = stagesBefore(session, stage).findLast((one) => one.stage === 'slice' && one.item === stage.item && one.commit === stage.commit)
  if (before === undefined) return unread
  const left = await findUnread($, folder, before, before.readers.map((name) => [name]))
  return left.items.length > 0 ? nothing : unread
}

/** All that the readers of the session left and nobody has read since, for the message that closes it. */
export async function allUnread($: EngineInterface, call: Call, live: Live): Promise<Unread> {
  const items: Unread['items'][number][] = []
  const unreadable: Unreadable[] = []
  for (const stage of live.session.stages ?? []) {
    const { chains } = await lookAtReaders($, live, stage)
    const left = await stillUnread($, call, live, stage, await unreadOf($, live.folder, chains.filter((chain) => !isHandedOn(stage, chain))))
    items.push(...left.items)
    unreadable.push(...left.unreadable)
  }
  return { items, unreadable }
}

/**
 * What of this is still unread that the readers of a stage left: none of it where a later stage reads the same anew, or where
 * nothing is left of what they read.
 */
async function stillUnread($: EngineInterface, call: Call, live: Live, stage: SessionStage, unread: Unread): Promise<Unread> {
  const { folder, session, kind } = live
  if (unread.items.length + unread.unreadable.length === 0) return unread
  const { items: orders } = await readOrders($, folder)
  const known = { work: { workspace: call.place.workspace, kind }, orders }
  for (const later of (session.stages ?? []).slice(stagesBefore(session, stage).length + 1)) {
    if (!(await isNoReading($, live, later)) && (await isSameReading($, known, later, stage))) return nothing
  }
  if (unread.items.length === 0) return unread
  if (kind === 'build' && stage.stage !== 'final' && (await isGone($, call, live, stage))) return nothing
  return kind === 'review' && (await isOver($, call, live, stage)) ? nothing : unread
}

/** The stages of the session in front of this one. */
const stagesBefore = ({ stages = [] }: Live['session'], { stage, number }: SessionStage): readonly SessionStage[] =>
  stages.slice(0, stages.findIndex((one) => one.stage === stage && one.number === number))

/**
 * Whether one of the stage's readers is none: the last word on what they said is that it is no reading, and nobody goes on
 * with it, or the stage was closed before anybody had reported in their place, as where they broke off. Who answered for a fix
 * since has read that fix alone.
 */
async function isNoReading($: EngineInterface, { folder }: Live, { readers, endedAt }: SessionStage): Promise<boolean> {
  const [{ items: orders }, { items: log }] = await Promise.all([readOrders($, folder), readLines($, logFolder(folder), asLogLine)])
  for (const reader of readers) {
    const name = orders.findLast((one) => lineOf(orders, one.name).includes(reader))?.name ?? reader
    const rounds = await roundsOnAll($, folder, lineOf(orders, name))
    if (endedAt !== undefined && !rounds.some((one) => isAccepted(one.name, one.round, log))) return true
    const [newest] = rounds
    if (newest !== undefined && isRefused(newest.name, newest.round, log)) return true
  }
  return false
}

/** The rounds of these agents, the newest first, but for each that answered for a fix alone. Whoever has not gone out has the first before it. */
async function roundsOnAll($: EngineInterface, folder: string, names: readonly string[]): Promise<readonly { readonly name: string; readonly round: number }[]> {
  const found: { name: string; round: number }[] = []
  for (const name of names) {
    const record = await readJson($, recordFile(folder, name), asHelper)
    for (let round = record.kind === 'found' ? (record.value.rounds ?? 1) : 1; round > 0; round -= 1) {
      const report = await readJson($, reportFile(folder, name, round), asReport)
      const isOnFix = report.kind === 'found' && !('unstructured' in report.value) && report.value.reread !== undefined
      if (!isOnFix) found.push({ name, round })
    }
  }
  return found
}

/** Whether this round was judged, and is no reading. */
const isRefused = (name: string, round: number, log: readonly LogLine[]): boolean =>
  log.some((line) => isOfKind(line, 'judged') && line.agent === name && line.round >= round) && !isAccepted(name, round, log)

/**
 * Whether nobody reads on where this stage of a review did: its author rewrote the change, and no branch holds the old range
 * any more, or for the whole of a range that was cut anew as one part, whose readers have seen all of it.
 */
async function isOver($: EngineInterface, call: Call, { folder, session }: Live, stage: SessionStage): Promise<boolean> {
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind !== 'found') return false
  for (const range of await findRanges($, call, { plan: plan.value, session })) {
    if (await isOfRange($, call.place.workspace, stage, range)) return stage.stage === 'whole' && (await readRange($, call, range)).isOnePart
  }
  return true
}

/**
 * Whether nothing is left of what a stage of a session that builds read: it was taken back or discarded since, or changed so
 * that no branch holds it any more.
 */
async function isGone($: EngineInterface, call: Call, { folder, session, work }: Live, stage: SessionStage): Promise<boolean> {
  const { items: log } = await readLines($, logFolder(folder), asLogLine)
  const { commit } = stage
  if (commit === null || session.beganAt === undefined) return false
  if (stage.stage === 'slice') {
    if ((await landingsAt($, call, { log, session }, stage)).length > 0) return false
    // Another item's work can stand on it, and says nothing of who is still to read it.
    const { items: records } = await readEntries($, agentsFolder(folder), asHelper)
    const own = records.flatMap(({ value }) => (value.item === stage.item ? [value.name] : []))
    for (const { agent, commit: tip } of await unlandedWork($, call, work)) {
      if (tip !== null && own.includes(agent) && (await isIn($, call.place.workspace, commit, tip, 'no'))) return false
    }
    return true
  }
  if (undosIn(log).length === 0) return false
  for (const one of landedHere({ log, session })) if (await isIn($, call.place.workspace, one.commit, commit, 'no')) return false
  const { outside, passed } = await findOutside($, call, { log, session }, session.beganAt, commit)
  return outside.length + passed.length === 0
}

/** Takes back each order of this stage that nobody went out with, but for these names. It gives why it could not, or `null`. */
export async function clearOrders(
  $: EngineInterface,
  call: Call,
  folder: string,
  { item, stage, number }: Pick<SessionStage, 'item' | 'stage' | 'number'>,
  keeps: readonly string[],
): Promise<Outcome | null> {
  const [{ items, unreadable }, records] = await Promise.all([readOrders($, folder), readEntries($, agentsFolder(folder), asHelper)])
  const helpers = records.items.map(({ value }) => value)
  const [shut] = [...unreadable, ...records.unreadable]
  const gone: string[] = []
  if (shut !== undefined) return endUnreadable(shut)
  for (const { name, text } of items) {
    const facts = readFacts(text, name)
    if (facts?.item !== item || facts.stage?.stage !== stage || facts.stage.number !== number) continue
    // `review` writes no order for who takes a reading up, so that one stands for a reader who broke off.
    if (facts.succeeds !== null) continue
    if (keeps.includes(name) || helpers.some((one) => one.name === name)) continue
    const unwritten = endUnwritten(await removeFile($, call, briefFile(folder, name)))
    if (unwritten !== null) return unwritten
    gone.push(name)
  }
  // A start of one of them that is held back would be named once it may go on, and there is no order for it any more.
  const held = (await readOpen($, call)).items.filter(({ kind, agent = '' }) => kind === 'dispatch' && gone.includes(agent))
  for (const { id } of held) {
    const unwritten = endUnwritten((await closeEntry($, call, id, 'withdrawn', texts.orderGone)) ?? { kind: 'stopped' })
    if (unwritten !== null) return unwritten
  }
  return null
}

/** Who reads at a stage, and how far each has come. */
interface Readers {
  /** Each reader the stage was ordered for, with those that took its work up, one after the other. */
  readonly chains: readonly (readonly string[])[]
  /** The names of those that run, or have not begun, so that a report of theirs is still to come. */
  readonly out: readonly string[]
  /** Those whose newest report was not judged. */
  readonly unjudged: readonly string[]
  /** Whether anybody has gone out for the stage. */
  readonly hasBegun: boolean
  /** What could not be read of them. */
  readonly unreadable: readonly Unreadable[]
}

/**
 * One that was stopped before it had reported is waited for no more: only somebody who takes its work up reports in its
 * place, and whether the stage was read well enough is judged elsewhere.
 */
export async function lookAtReaders(
  $: EngineInterface,
  { folder, work, session }: Live,
  stage: SessionStage,
): Promise<Readers> {
  const reports = reportsFolder(folder)
  const [orders, records, running, filed, log] = await Promise.all([
    readOrders($, folder),
    readEntries($, agentsFolder(folder), asHelper),
    findRunning($, work, folder),
    reach($, reports, $.fs.list(reports)),
    readLines($, logFolder(folder), asLogLine),
  ])
  const chainOf = (name: string): readonly string[] => {
    const heir = orders.items.findLast(({ succeeds }) => succeeds === name)
    return heir === undefined ? [name] : [name, ...chainOf(heir.name)]
  }
  const chains = stage.readers.map(chainOf)
  const all = new Set(chains.flat())
  const files = [agentsFolder(folder), ...[...all].map((name) => recordFile(folder, name))]
  // An order that cannot be read may be one that takes the work of one of them up.
  const shut = [...orders.unreadable, ...records.unreadable.filter(({ path }) => files.includes(path))]
  const helpers = records.items.map(({ value }) => value).filter(({ name }) => all.has(name))
  const atWork = running.agents.map(({ name }) => name)
  const hasBegun = (name: string): boolean => helpers.some((one) => one.name === name)
  const waits = chains.map((chain) => chain.at(-1) ?? '').filter((name) => !hasBegun(name))
  return {
    chains,
    hasBegun: [...all].some((name) => hasBegun(name) || atWork.includes(name)),
    out: [...new Set([...[...all].filter((name) => atWork.includes(name)), ...waits])],
    // A line of the log that cannot be read may be a judgement: then its report counts as not judged, and is judged again.
    unjudged: findUnjudged({
      session,
      helpers,
      running: atWork,
      filed: filed.kind === 'found' ? filed.value.map(({ name }) => name) : [],
      log: log.items,
    }).map(({ name }) => name),
    // Whoever runs behind a file that cannot be read may be one of them.
    unreadable: [...shut, ...running.unreadable, ...(filed.kind === 'unreadable' ? [filed.file] : [])],
  }
}

/** What readers named as unread, each entry with whose it is, and the files that could not be read of it. */
interface Unread {
  readonly items: readonly { readonly of: string; readonly what: string; readonly left: string }[]
  readonly unreadable: readonly Unreadable[]
}
const nothing: Unread = { items: [], unreadable: [] }

/** Whether a further reader got what this one left. */
const isHandedOn = ({ further = [] }: SessionStage, chain: readonly string[]): boolean => further.some(({ of }) => chain.includes(of))

/** What the first readers of a stage left, where no further reader got it. */
export async function findUnread($: EngineInterface, folder: string, stage: SessionStage, chains: Readers['chains']): Promise<Unread> {
  const isFurther = (chain: readonly string[]): boolean => stage.further?.some(({ name }) => chain.includes(name)) === true
  return unreadOf($, folder, chains.filter((chain) => !isHandedOn(stage, chain) && !isFurther(chain)))
}

/** What these readers named as unread in their newest report that answers this. */
async function unreadOf($: EngineInterface, folder: string, chains: Readers['chains']): Promise<Unread> {
  const items: Unread['items'][number][] = []
  const unreadable: Unreadable[] = []
  for (const chain of chains) {
    for (const name of chain.toReversed()) {
      const answer = await newestUnread($, folder, name)
      if (answer?.kind === 'unreadable') unreadable.push(answer.file)
      if (answer?.kind === 'found') items.push(...answer.value.map((one) => ({ of: name, ...one })))
      if (answer !== null) break
    }
  }
  return { items, unreadable }
}

/** The field `unread` of the newest report of this agent that has one: the reading of a fix is not asked for it. One that was sent back says nothing. */
async function newestUnread($: EngineInterface, folder: string, name: string) {
  const { items: log } = await readLines($, logFolder(folder), asLogLine)
  const record = await readJson($, recordFile(folder, name), asHelper)
  for (let round = record.kind === 'found' ? (record.value.rounds ?? 1) : 0; round > 0; round -= 1) {
    const report = await readJson($, reportFile(folder, name, round), asReport)
    if (report.kind === 'unreadable') return report
    if (report.kind !== 'found' || 'unstructured' in report.value || isRefused(name, round, log)) continue
    if (report.value.unread !== undefined) return { kind: 'found', value: report.value.unread } as const
  }
  return null
}
