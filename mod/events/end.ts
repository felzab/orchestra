// The end of an agent's run and of a turn.
//
// At the end of an agent of orchestra's the coordinator receives the program's own account and never the agent's closing
// text: what its stored report says, or how it ended. An agent that ends without a report is sent back once to file it,
// and one that ends with an error is recorded as failed with no word of the error. While the person's stop stands, the
// text says how many agents still work, and after `/orchestra:switch` the last end says that the person can change the
// account now.
import type {
  AgentReportInput,
  AgentReportResult,
  EngineInterface,
  TurnCompleteInput,
  TurnCompleteResult,
} from 'claude-code'
import { type FaultPlace, StepFailed } from '../core/fault.ts'
import { findOpenSession } from '../core/holder.ts'
import { planFile, reportFile, reportPage, workFile, workFolder } from '../core/paths.ts'
import {
  asHelper,
  asPlan,
  asReport,
  asWork,
  type Helper,
  type Report,
  type UnstructuredReport,
} from '../core/records.ts'
import { renderReport } from '../core/report.ts'
import { timeAt } from '../core/time.ts'
import type { DispatchHold, GoingOn, Scope, Unreadable, Written } from '../core/types.ts'
import { findRunning, findStarted, recordFile } from '../io/agents.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { changeJson, readJson, writeJson, writeText } from '../io/store.ts'
import { nameFile } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { stopWords } from '../ops/registry.ts'
import { hasReportFault, idsOf, markReportFault } from '../ops/report.ts'
import { readStop, type StopWords } from '../ops/stop.ts'
import { endSteps, endTexts } from '../text/report.ts'
import { findHold } from './dispatch.ts'
import { makeScope, scopeFor } from './session.ts'

/** The agent whose end this is, in its own work. */
interface Ending {
  readonly scope: Scope
  /** Its work, and the work's folder. */
  readonly work: string
  readonly folder: string
  readonly name: string
  readonly round: number
  readonly agentId: string
  readonly place: FaultPlace
}

/**
 * What the agent's parent receives. For an agent of orchestra's it is the program's own text, or `{ consumed }` where the
 * agent was sent back to file its report. Any other agent's end goes on as `goOn` gives it. A fault of the handler's,
 * before `goOn` or after it, leaves the end as Claude Code made it. Each entry of `holds` is asked before the program sends
 * an agent back, and where one holds, nothing is sent.
 */
export async function answerReport(
  $: EngineInterface,
  e: AgentReportInput,
  run: GoingOn<AgentReportInput, AgentReportResult>,
  holds: readonly DispatchHold[],
  words: StopWords = stopWords(),
): Promise<AgentReportResult> {
  const found = await findStarted($, e.agentId)
  if (found.kind === 'unreadable') throw new StepFailed(endSteps.findAgent, new Error(found.file.cause))
  if (found.kind === 'missing') return run.goOn(e)
  const { work, name, conversation } = found.value
  const scope = scopeFor($, await makeScope($, run), conversation)
  run.know(scope)
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, recordFile(folder, name), asHelper)
  if (record.kind === 'unreadable') throw new StepFailed(endSteps.readRecord, new Error(record.file.cause))
  if (record.kind === 'missing') return run.goOn(e)
  const round = record.value.rounds ?? 1
  const stored = await readJson($, reportFile(folder, name, round), asReport)
  // An end by error needs no report, and a fault here would pass on Claude Code's end, which holds the error's text.
  if (stored.kind === 'unreadable' && e.status !== 'failed') {
    throw new StepFailed(endSteps.readReport, new Error(stored.file.cause))
  }

  const beneath = await run.goOn(e)
  // A hook beneath took the end, and the program has nothing to add to what nobody receives.
  if (beneath.consumed !== undefined) return beneath
  const place: FaultPlace = { event: 'agent.report', operation: null, tool: null, agentId: e.agentId, payload: e }
  const ending: Ending = { scope, work, folder, name, round, agentId: e.agentId, place }
  const page = reportPage(folder, name, round)
  /** The text of the end, with what the person's stop adds to it, which is said after the record is written. */
  const told = async (text: string, isStopped = false): Promise<AgentReportResult> => {
    const added = await whileStopped($, ending, words, isStopped)
    return { text: [text, ...(added ?? [])].join('\n') }
  }

  // The error's text is the platform's, and the record, the log and the text below hold none of it. The text stands
  // before anything is written, and `settle` and `whileStopped` throw nothing, so that no fault passes on Claude Code's
  // end.
  if (e.status === 'failed') {
    const text = endTexts.failed(name)
    await settle($, ending, { state: 'failed', report: stored.kind === 'found' ? page : null })
    return told(text)
  }
  const isFaulted = await hasReportFault($, e.agentId)
  if (stored.kind === 'found') {
    await settle($, ending, { state: 'unstructured' in stored.value ? 'ended' : 'reported', report: page })
    return told(accountOf(name, stored.value, page))
  }
  if (e.status === 'stopped') {
    await settle($, ending, { state: 'stopped' })
    return told(endTexts.stopped(name), true)
  }
  // It ended a second time without the call, or after a call of it broke: its last text is filed as it stands.
  if (isFaulted || record.value.isSentBack === true) {
    const filed = await fileUnstructured($, ending, record.value.item ?? null, e.text)
    await settle($, ending, { state: 'ended', report: page })
    return told(accountOf(name, filed, page))
  }
  const held = await findHold(holds, scope, name)
  if (held !== null) {
    await settle($, ending, { state: 'ended' })
    // While the person's stop stands, a successor takes its work up once they go on.
    const added = await whileStopped($, ending, words, false)
    const text = added === null ? endTexts.heldEnd(name, held.sentence) : endTexts.endedWhileStopped(name)
    return { text: [text, ...(added ?? [])].join('\n') }
  }
  return sendBack($, ending)
}

/**
 * What the end of an agent adds while the person's stop stands in its work, or `null` where none stands: how many of
 * orchestra's agents still work, for an end nobody stopped (`isStopped` false), and at the last end after
 * `/orchestra:switch`, whoever stopped it, what the coordinator does and tells the person. It throws nothing: a fault is
 * recorded, and the end then says that the count is not known.
 */
async function whileStopped(
  $: EngineInterface,
  ending: Ending,
  words: StopWords,
  isStopped: boolean,
): Promise<readonly string[] | null> {
  try {
    const { folder } = ending
    const work = await readJson($, workFile(folder), asWork)
    if (work.kind === 'unreadable') return [nameFile(work.file), endTexts.notCounted]
    const stoppedAt = work.kind === 'found' ? (findOpenSession(work.value)?.stoppedAt ?? null) : null
    if (stoppedAt === null) return null
    const stop = await readStop($, folder, stoppedAt)
    if (stop.kind === 'unreadable') return [nameFile(stop.file), endTexts.notCounted]
    const others = await countOthers($, ending)
    if (others.kind === 'unreadable') return [nameFile(others.file), endTexts.notCounted]
    const isSwitch = stop.isFinish && !stop.isStoppedSince
    if (others.names.length === 0 && isSwitch) return [endTexts.lastEnded(words.steps)]
    return isStopped ? [] : [endTexts.stillWork(others.names)]
  } catch (error) {
    const { scope, place } = ending
    showFault($, place, await recordFault($, scope, new StepFailed(endSteps.countRunning, error), place))
    return [endTexts.notCounted]
  }
}

/**
 * The names of the agents of orchestra's of this work that still work, besides the one whose end this is, by the rule of
 * the stop. One whose own end has written its record is not among them, though Claude Code may list it as running until
 * that end is over, so that of two ends close together the second counts the first as ended.
 */
async function countOthers(
  $: EngineInterface,
  { work, folder, agentId }: Ending,
): Promise<
  | { readonly kind: 'count'; readonly names: readonly string[] }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }
> {
  const { agents, unreadable } = await findRunning($, work, folder)
  const [shut] = unreadable
  if (shut !== undefined) return { kind: 'unreadable', file: shut }
  const names: string[] = []
  for (const agent of agents) {
    if (agent.agentId === agentId) continue
    const record = await readJson($, recordFile(folder, agent.name), asHelper)
    if (record.kind === 'unreadable') return record
    if (record.kind === 'found' && hasEnded(record.value)) continue
    names.push(agent.name)
  }
  return { kind: 'count', names }
}

const hasEnded = ({ state }: Helper): boolean => state !== 'dispatched' && state !== 'running'

/**
 * Sends the agent back once with the one instruction to call `report`. Only where Claude Code took the message is the
 * end consumed, so that none is lost; otherwise it is passed on as an end without a report. The record says it was sent
 * back before the message goes, since the agent's next end may come before anything written after it, and where it
 * cannot say so, nothing is sent: the agent would otherwise be sent back at each of its ends, and none reach the
 * coordinator.
 */
async function sendBack($: EngineInterface, ending: Ending): Promise<AgentReportResult> {
  const { scope, name, agentId, place } = ending
  const lastEventAt = await lastEventOf($, agentId)
  const path = recordFile(ending.folder, name)
  const marked = await changeJson($, scope, path, asHelper, (old) =>
    old === null ? null : { isSentBack: true, ...lastEventAt },
  )
  if (marked.kind !== 'written') {
    await tellMissed($, scope, place, [[endSteps.writeRecord, marked]])
    await settle($, ending, { state: 'ended' })
    return { text: endTexts.unmarked(name) }
  }
  const sent = await $.session.send({ to: { agentId }, text: endTexts.callReport })
  if (sent.isDelivered) {
    const logged = await logLine($, scope, 'sentBack', { agent: name, round: ending.round })
    await tellMissed($, scope, place, [[endSteps.writeLog, logged]])
    return { consumed: endTexts.sentBack(name) }
  }
  await settle($, ending, { state: 'ended' })
  return { text: endTexts.unsent(name, sent.reason) }
}

/** What the coordinator reads of a stored report. */
function accountOf(name: string, report: Report, page: string): string {
  if ('unstructured' in report) return endTexts.unstructured(name, page)
  const counts = { important: 0, minor: 0, optional: 0 }
  for (const finding of report.findings) counts[finding.class] += 1
  const { status, summary, questions } = report
  return endTexts.reported(name, { status, summary, counts, hasQuestions: questions.length > 0, page })
}

/**
 * Files the agent's last text as a report marked `unstructured`, with every requirement id of its order recorded as not
 * named, and its page beside it, with each key and token taken out. A file that cannot be written is a fault, so that the
 * end then goes on as Claude Code made it.
 */
async function fileUnstructured(
  $: EngineInterface,
  { scope, folder, name, round }: Ending,
  item: string | null,
  text: string,
): Promise<UnstructuredReport> {
  const plan = await readJson($, planFile(folder), asPlan)
  if (plan.kind === 'unreadable') throw new StepFailed(endSteps.readPlan, new Error(plan.file.cause))
  const masked = await maskWords($, scope, text)
  const report: UnstructuredReport = {
    name,
    round,
    at: timeAt(await $.clock.now()),
    unstructured: masked.text,
    notNamed: idsOf(plan.kind === 'found' ? plan.value : null, item),
  }
  const filed = await writeJson($, scope, reportFile(folder, name, round), report)
  if (filed.kind !== 'written') throw new StepFailed(endSteps.writeReport, new Error(filed.kind))
  const shown = await writeText($, scope, reportPage(folder, name, round), renderReport(report))
  if (shown.kind !== 'written') throw new StepFailed(endSteps.writePage, new Error(shown.kind))
  return report
}

/**
 * Writes the record once at the end of a round, with the time the agent was last heard of, adds the line of the log,
 * `reported` or `ended` with the state, and names the dispatch that has waited longest for a free place, since the agent
 * no longer runs. The round's send-back, and the mark that a call of `report` broke in it, are over, so a later round
 * starts without either. It throws nothing: what breaks or cannot be written is recorded as one fault, and the
 * coordinator still receives the program's text of the end.
 */
async function settle(
  $: EngineInterface,
  ending: Ending,
  change: { readonly state: Exclude<Helper['state'], 'dispatched' | 'running'>; readonly report?: string | null },
): Promise<void> {
  try {
    await writeEnd($, ending, change)
  } catch (error) {
    const { scope, place } = ending
    showFault($, place, await recordFault($, scope, new StepFailed(endSteps.writeRecord, error), place))
  }
}

async function writeEnd(
  $: EngineInterface,
  ending: Ending,
  change: { readonly state: Exclude<Helper['state'], 'dispatched' | 'running'>; readonly report?: string | null },
): Promise<void> {
  const { scope, folder, name, round, agentId, place } = ending
  const lastEventAt = await lastEventOf($, agentId)
  const written = await changeJson($, scope, recordFile(folder, name), asHelper, (old) =>
    old === null ? null : { ...change, isSentBack: false, ...lastEventAt },
  )
  await markReportFault($, agentId, false)
  const { state } = change
  const logged =
    state === 'reported'
      ? await logLine($, scope, 'reported', { agent: name, round })
      : await logLine($, scope, 'ended', { agent: name, round, state })
  await tellMissed($, scope, place, [
    [endSteps.writeRecord, written],
    [endSteps.writeLog, logged],
  ])
  await nameWaiting($, ending)
}

/** The time the agent was last heard of, as `$.state` keeps it, as a change of the record, or none where none is kept. */
async function lastEventOf($: EngineInterface, agentId: string): Promise<{ readonly lastEventAt?: string }> {
  const { value } = await $.state.get({ plugin: 'orchestra', key: 'lastEventAt', id: agentId })
  return value === undefined ? {} : { lastEventAt: value }
}

/**
 * Submits one line that names the dispatch that has waited longest for a free place among the agents that run at once,
 * of those no end has named yet, since each end frees one place. Where every waiting one was named, the oldest is named
 * again, so that a line the coordinator missed is not the last. The line waits for the coordinator's turn to end, so it
 * is not waited for here; where it fails, that is one fault.
 */
async function nameWaiting($: EngineInterface, { scope, work, folder, place }: Ending): Promise<void> {
  const { items, unreadable } = await readOpen($, scope, work)
  const [shut] = unreadable
  if (shut !== undefined)
    await tellMissed($, scope, place, [[endSteps.nameWaiting, { kind: 'unreadable', file: shut }]])
  const keyOf = ({ id }: { readonly id: string }): string => `${folder}#${id}`
  const all = items.filter(
    (entry) => entry.kind === 'dispatch' && entry.trigger === 'slot' && entry.agent !== undefined,
  )
  const { value: named = [] } = await $.state.get({ plugin: 'orchestra', key: 'namedDispatches' })
  const waiting = all.find((entry) => !named.includes(keyOf(entry))) ?? all[0]
  // What another work's ending named stays, and of this work only what still waits.
  const open = new Set(all.map(keyOf))
  const kept = named.filter((key) => !key.startsWith(`${folder}#`) || open.has(key))
  if (waiting?.agent === undefined) {
    await $.state.set({ plugin: 'orchestra', key: 'namedDispatches' }, kept)
    return
  }
  await $.state.set({ plugin: 'orchestra', key: 'namedDispatches' }, [...new Set([...kept, keyOf(waiting)])])
  void $.prompt.submit({ text: endTexts.slotFree(waiting.agent, waiting.id) }).catch(async (error: unknown) => {
    showFault($, place, await recordFault($, scope, new StepFailed(endSteps.nameWaiting, error), place))
  })
}

/**
 * Records the first write that did not go through as one fault, and tells the person once, without throwing: the end the
 * coordinator receives is right all the same. Where another conversation took the folder, nothing is amiss.
 */
async function tellMissed(
  $: EngineInterface,
  scope: Scope,
  place: FaultPlace,
  writes: readonly (readonly [string, Written | null])[],
): Promise<void> {
  const missed = writes.find(
    ([, written]) => written !== null && written.kind !== 'written' && written.kind !== 'stopped',
  )
  if (missed === undefined) return
  const [step, written] = missed
  showFault($, place, await recordFault($, scope, new StepFailed(step, new Error(written?.kind)), place))
}

/** The end of a turn, an agent's among them, which goes on by `goOn`. */
export function answerTurnEnd(
  $: EngineInterface,
  e: TurnCompleteInput,
  run: GoingOn<TurnCompleteInput, TurnCompleteResult>,
): Promise<TurnCompleteResult> {
  return run.goOn(e)
}
