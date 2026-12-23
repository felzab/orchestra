// Closes a stage of the review: what its readers read goes once each of them has been judged.
import type { EngineInterface } from 'claude-code'
import { findUnjudged } from '../core/due.ts'
import { readFacts } from '../core/order.ts'
import { agentsFolder, briefFile, logFolder, reportFile, reportsFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asReport, type SessionStage } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Outcome, Unreadable } from '../core/types.ts'
import { findRunning, readOrders, recordFile } from '../io/agents.ts'
import { changeStage, folderOf, nameOf } from '../io/frozen-copy.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { closeEntry, readOpen } from '../io/ledger.ts'
import { removeTree } from '../io/remove-tree.ts'
import { reach, readEntries, readJson, readLines, removeFile } from '../io/store.ts'
import { endUnreadable, endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { frozenTexts as texts, stageSteps } from '../text/frozen-copy.ts'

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
  // A later stage of the kind reads all of it anew, what this one left among it.
  const isNewest = live.session.stages?.findLast((one) => one.stage === stage.stage)?.number === stage.number
  const isAsked = isNewest && (live.session.way === 'thorough' || stage.stage === 'final')
  const unread = isAsked ? await findUnread($, live.folder, stage, chains) : { items: [], unreadable: [] }
  call.signal.throwIfAborted()
  const whys = [
    ...(out.length === 0 ? [] : [texts.notReported(out)]),
    ...(unjudged.length === 0 ? [] : [texts.notJudged(unjudged)]),
    ...(unread.items.length === 0 ? [] : [texts.notRead(stage.stage, unread.items)]),
    ...unread.unreadable.map(nameFile),
  ]
  return { whys, isUnsent: false }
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

/**
 * What the first readers named as unread in their newest report that answers this, where no further reader got it. What a
 * further one names in its turn is asked of nobody.
 */
export async function findUnread(
  $: EngineInterface,
  folder: string,
  { further = [] }: SessionStage,
  chains: Readers['chains'],
) {
  const items: { readonly of: string; readonly what: string; readonly left: string }[] = []
  const unreadable: Unreadable[] = []
  for (const chain of chains) {
    if (further.some(({ name, of }) => chain.includes(name) || chain.includes(of))) continue
    for (const name of chain.toReversed()) {
      const answer = await newestUnread($, folder, name)
      if (answer?.kind === 'unreadable') unreadable.push(answer.file)
      if (answer?.kind === 'found') items.push(...answer.value.map((one) => ({ of: name, ...one })))
      if (answer !== null) break
    }
  }
  return { items, unreadable }
}

/** The field `unread` of the newest report of this agent that has one: the reading of a fix is not asked for it. */
async function newestUnread($: EngineInterface, folder: string, name: string) {
  const record = await readJson($, recordFile(folder, name), asHelper)
  for (let round = record.kind === 'found' ? (record.value.rounds ?? 1) : 0; round > 0; round -= 1) {
    const report = await readJson($, reportFile(folder, name, round), asReport)
    if (report.kind === 'unreadable') return report
    if (report.kind !== 'found' || 'unstructured' in report.value) continue
    if (report.value.unread !== undefined) return { kind: 'found', value: report.value.unread } as const
  }
  return null
}
