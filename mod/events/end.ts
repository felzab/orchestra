// The end of an agent's run.
//
// At the end of an agent of orchestra's the coordinator receives the program's own account and never the agent's closing
// text: what its stored report says, or how it ended. An agent that ends without a report is sent back once to file it,
// but under a plain stop; where it is not sent back, its last text is filed as it stands. One that ends with an error is
// recorded as failed with no word of the error. While the person's stop stands, the
// text says how many agents still work, and after `/orchestra:switch` the last end tells the person, by the coordinator's
// reply and by a notification, that they can change the account now.
import type { AgentReportInput, AgentReportResult, EngineInterface } from 'claude-code'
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
import type { GoingOn, Scope, Unreadable, Written } from '../core/types.ts'
import { findRunning, findStarted, isUnderWay, noteStarted, recordFile } from '../io/agents.ts'
import { endClaims } from '../io/claims.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { nameChanges } from '../io/outside-changes.ts'
import { changeJson, readJson, writeJson, writeText } from '../io/store.ts'
import { noteTip } from '../io/tree-record.ts'
import { nameFile } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { stopWords } from '../ops/registry.ts'
import { hasReportFault, idsOf, markReportFault } from '../ops/report.ts'
import type { StopWords } from '../ops/stop.ts'
import { endSteps, endTexts } from '../text/report.ts'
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
  /** The conversation that sent it out, which after a clear is not this one. */
  readonly dispatcher: string
  readonly place: FaultPlace
  readonly words: StopWords
}

/**
 * What the agent's parent receives. For an agent of orchestra's it is the program's own text, or `{ consumed }` where the
 * agent was sent back to file its report. Any other agent's end goes on as `goOn` gives it. A fault of the handler's,
 * before `goOn` or after it, leaves the end as Claude Code made it.
 */
export async function answerReport(
  $: EngineInterface,
  e: AgentReportInput,
  run: GoingOn<AgentReportInput, AgentReportResult>,
  words: StopWords = stopWords(),
): Promise<AgentReportResult> {
  const found = await findStarted($, e.agentId)
  if (found.kind === 'unreadable') throw new StepFailed(endSteps.findAgent, new Error(found.file.cause))
  if (found.kind === 'missing') return run.goOn(e)
  // An end this process saw is an end, whatever comes of its record, so that `runs` no longer counts the agent once
  // Claude Code's list forgets it. A send-back notes it as started again.
  await $.state.set({ plugin: 'orchestra', key: 'startedAgents', id: e.agentId }, false)
  const { work, name, conversation: dispatcher } = found.value
  const scope = scopeFor($, await makeScope($, run), dispatcher)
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
  const ending: Ending = { scope, work, folder, name, round, agentId: e.agentId, dispatcher, place, words }
  const page = reportPage(folder, name, round)
  const close = (change: Change, said: Said): Promise<AgentReportResult> => closeEnd($, ending, change, said)
  /** Files its last text as it stands, as an unstructured report. */
  const fileLast = async (): Promise<AgentReportResult> => {
    const filed = await fileUnstructured($, ending, record.value.item ?? null, e.text)
    if (filed === null) return close({ state: 'ended' }, { text: endTexts.notSentBack(name) })
    return close({ state: 'ended', report: page }, { text: accountOf(name, filed, page) })
  }

  // The error's text is the platform's, and the record, the log and the text below hold none of it. The text stands
  // before anything is written, and `closeEnd` throws nothing, so that no fault passes on Claude Code's end.
  if (e.status === 'failed') {
    // A report filed before the error is the round's account all the same.
    if (stored.kind === 'found') {
      return close({ state: 'failed', report: page }, { text: accountOf(name, stored.value, page) })
    }
    return close({ state: 'failed', report: null }, { text: endTexts.failed(name), isContinued: true })
  }
  const isFaulted = await hasReportFault($, e.agentId)
  if (stored.kind === 'found') {
    const state = 'unstructured' in stored.value ? 'ended' : 'reported'
    return close({ state, report: page }, { text: accountOf(name, stored.value, page) })
  }
  if (e.status === 'stopped') {
    return close({ state: 'stopped' }, { text: endTexts.stopped(name), isContinued: true, isStopped: true })
  }
  // It ended a second time without the call, or after a call of it broke: its last text is filed as it stands. After a
  // clear, Claude Code takes a message to an agent of the cleared conversation and never starts it again.
  if (isFaulted || record.value.isSentBack === true || dispatcher !== scope.place.conversation) return fileLast()
  // While the person changes the account, each agent files its report, as the switch's reply says, so the send-back
  // passes the stop. Under a plain stop, or where the stop cannot be read, nothing starts, and its last text is filed.
  const recorded = await readJson($, workFile(folder), asWork)
  const session = recorded.kind === 'found' ? findOpenSession(recorded.value) : null
  const isHeld =
    recorded.kind === 'unreadable' || (session !== null && session.stoppedAt !== null && session.isSwitching !== true)
  return isHeld ? fileLast() : sendBack($, ending, fileLast)
}

/** What an end says, which `closeEnd` tells. */
interface Said {
  readonly text: string
  readonly isContinued?: boolean
  readonly isStopped?: boolean
}

type Change = { readonly state: Exclude<Helper['state'], 'dispatched' | 'running'>; readonly report?: string | null }

/**
 * The one way an end that was not sent back goes: it writes the record, and gives `text` with what follows it. That is
 * that another conversation took the folder; or, while the person's stop stands, how many others still work unless
 * `isStopped`; or, where none stands, that a message continues the agent where `isContinued`, and the line on the
 * dispatches that wait for a free place; and last what changed outside the agents' places while they worked. The last end
 * after `/orchestra:switch` notifies the person too. It throws nothing.
 */
async function closeEnd($: EngineInterface, ending: Ending, change: Change, said: Said): Promise<AgentReportResult> {
  const { text, isContinued = false, isStopped = false } = said
  if (await settle($, ending, change)) return { text: `${text}\n${endTexts.elsewhere}` }
  const { scope, work, name, agentId } = ending
  await orFault($, ending, endSteps.noteTip, () => noteTip($, scope, { work, name }))
  await orFault($, ending, endSteps.endClaims, () => endClaims($, scope, { work, name, why: 'ended' }))
  const changes = await orFault($, ending, endSteps.nameChanges, () => nameChanges($, scope, agentId))
  const { stands, lines, isLast } = await whileStopped($, ending, isStopped)
  const own = stands === false && isContinued ? `${text} ${endTexts.continues}` : text
  const waiting = stands === false ? await waitingLine($, ending) : null
  // The person is notified by the program itself, and what comes of it changes nothing: the reply tells them too.
  if (isLast === true) {
    await $.tool
      .call({ tool: 'PushNotification', message: endTexts.canChangeNow, status: 'proactive' })
      .catch(() => null)
  }
  return { text: [own, ...lines, ...[waiting, changes].filter((line) => line !== null)].join('\n') }
}

/** What the step gives, or `null` where it breaks, which is one fault and costs the end nothing else. */
async function orFault<T>(
  $: EngineInterface,
  { scope, place }: Ending,
  step: string,
  run: () => Promise<T>,
): Promise<T | null> {
  try {
    return await run()
  } catch (error) {
    showFault($, place, await recordFault($, scope, new StepFailed(step, error), place))
    return null
  }
}

/** What an end adds while the person's stop stands: whether it stands, `null` where that is not known, and the lines. */
interface WhileStopped {
  readonly stands: boolean | null
  readonly lines: readonly string[]
  readonly isLast?: true
}

/**
 * What the end of an agent adds while the person's stop stands in its work: how many of orchestra's agents still work, for
 * an end nobody stopped (`isStopped` false), and at the last end after `/orchestra:switch`, whoever stopped it, what the
 * coordinator does and tells the person. Where `work.json` cannot be read, it names the file and claims no stop. It throws
 * nothing, since `readJson` answers every failure: where the count breaks, that is one fault, and the end says that the
 * count is not known.
 */
async function whileStopped($: EngineInterface, ending: Ending, isStopped: boolean): Promise<WhileStopped> {
  const { folder, scope, place } = ending
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return { stands: null, lines: [nameFile(work.file)] }
  const session = work.kind === 'found' ? findOpenSession(work.value) : null
  if (session === null || session.stoppedAt === null) return { stands: false, lines: [] }
  const isSwitching = session.isSwitching === true
  const others = await countOthers($, ending).catch(async (error: unknown) => {
    showFault($, place, await recordFault($, scope, new StepFailed(endSteps.countRunning, error), place))
    return null
  })
  // Where the count cannot be told: under a switch, the coordinator tells the person so.
  const uncounted = isSwitching ? [endTexts.notCounted, endTexts.notCountedSwitching] : [endTexts.notCounted]
  if (others === null) return { stands: true, lines: uncounted }
  if (others.kind === 'unreadable') return { stands: true, lines: [nameFile(others.file), ...uncounted] }
  if (others.names.length === 0 && isSwitching) {
    return { stands: true, lines: [endTexts.lastEnded(ending.words.steps)], isLast: true }
  }
  return { stands: true, lines: isStopped ? [] : [endTexts.stillWork(others.names)] }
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
  // One that Claude Code lists as waiting for its own background work still works, whatever its record says.
  const waiting = new Set((await $.agent.list()).flatMap(({ id, status }) => (status === 'waiting' ? [id] : [])))
  const names: string[] = []
  for (const agent of agents) {
    if (agent.agentId === agentId) continue
    const record = await readJson($, recordFile(folder, agent.name), asHelper)
    if (record.kind === 'unreadable') return record
    if (record.kind === 'found' && !isUnderWay(record.value) && !waiting.has(agent.agentId)) continue
    names.push(agent.name)
  }
  return { kind: 'count', names }
}

/**
 * Sends the agent back once with the one instruction to call `report`. Only where Claude Code took the message is the
 * end consumed, so that none is lost; otherwise its last text is filed by `fileLast`. The record says it was sent back
 * before the message goes, since the agent's next end may come before anything written after it, and where it cannot
 * say so, nothing is sent: the agent would otherwise be sent back at each of its ends, and none reach the coordinator.
 */
async function sendBack(
  $: EngineInterface,
  ending: Ending,
  fileLast: () => Promise<AgentReportResult>,
): Promise<AgentReportResult> {
  const { scope, name, agentId, place } = ending
  const lastEventAt = await lastEventOf($, agentId)
  const path = recordFile(ending.folder, name)
  const marked = await changeJson($, scope, path, asHelper, (old) =>
    old === null ? null : { isSentBack: true, ...lastEventAt },
  )
  // Where another conversation took the folder, the mark was not missed: nothing is sent there.
  if (marked.kind === 'stopped') return closeEnd($, ending, { state: 'ended' }, { text: endTexts.notSentBack(name) })
  if (marked.kind !== 'written') {
    await tellMissed($, scope, place, [[endSteps.writeRecord, marked]])
    return fileLast()
  }
  const sent = await $.session.send({ to: { agentId }, text: endTexts.callReport })
  if (!sent.isDelivered) return fileLast()
  await noteStarted($, agentId)
  return { consumed: endTexts.sentBack(name) }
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
 * end then goes on as Claude Code made it. `null` where another conversation took the folder, which is none.
 */
async function fileUnstructured(
  $: EngineInterface,
  { scope, folder, name, round }: Ending,
  item: string | null,
  text: string,
): Promise<UnstructuredReport | null> {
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
  if (filed.kind === 'stopped') return null
  if (filed.kind !== 'written') throw new StepFailed(endSteps.writeReport, new Error(filed.kind))
  const shown = await writeText($, scope, reportPage(folder, name, round), renderReport(report))
  if (shown.kind !== 'written') throw new StepFailed(endSteps.writePage, new Error(shown.kind))
  return report
}

/**
 * Writes the record once at the end of a round, with the time the agent was last heard of, and adds the line of the log,
 * `reported` or `ended` with the state. The round's send-back, and the mark that a call of `report` broke in it, are
 * over, so a later round starts without either. It throws nothing: what breaks or cannot be written is recorded as one
 * fault, and the coordinator still receives the program's text of the end. It answers whether another conversation has
 * taken the folder, as the record's write says: the work is then that conversation's, and nothing more is written or
 * named here.
 */
async function settle($: EngineInterface, ending: Ending, change: Change): Promise<boolean> {
  const { scope, folder, name, round, agentId, dispatcher, place } = ending
  try {
    const lastEventAt = await lastEventOf($, agentId)
    const written = await changeJson($, scope, recordFile(folder, name), asHelper, (old) =>
      old === null ? null : { ...change, isSentBack: false, ...lastEventAt },
    )
    await markReportFault($, agentId, false)
    if (written.kind === 'stopped') return true
    const { state } = change
    const logged =
      state === 'reported'
        ? await logLine($, scope, 'reported', { agent: name, round }, null, dispatcher)
        : await logLine($, scope, 'ended', { agent: name, round, state }, null, dispatcher)
    await tellMissed($, scope, place, [
      [endSteps.writeRecord, written],
      [endSteps.writeLog, logged],
    ])
  } catch (error) {
    showFault($, place, await recordFault($, scope, new StepFailed(endSteps.writeRecord, error), place))
  }
  return false
}

/** The time the agent was last heard of, as `$.state` keeps it, as a change of the record, or none where none is kept. */
async function lastEventOf($: EngineInterface, agentId: string): Promise<{ readonly lastEventAt?: string }> {
  const { value } = await $.state.get({ plugin: 'orchestra', key: 'lastEventAt', id: agentId })
  return value === undefined ? {} : { lastEventAt: value }
}

/**
 * The line that names every dispatch that waits for a free place among the agents that run at once, in the order in which
 * they came, so the one that has waited longest first, or `null` where none waits. It ends the text of the end itself,
 * since Claude Code takes no prompt from within it. A ledger that cannot be read costs the line alone, as one fault. It
 * throws nothing.
 */
async function waitingLine($: EngineInterface, { scope, work, place }: Ending): Promise<string | null> {
  try {
    const { items, unreadable } = await readOpen($, scope, work)
    const [shut] = unreadable
    if (shut !== undefined) {
      await tellMissed($, scope, place, [[endSteps.nameWaiting, { kind: 'unreadable', file: shut }]])
      return null
    }
    const waiting = items.flatMap(({ kind, trigger, agent, id }) =>
      kind === 'dispatch' && trigger === 'slot' && agent !== undefined ? [{ agent, id }] : [],
    )
    return waiting.length === 0 ? null : endTexts.slotFree(waiting)
  } catch (error) {
    showFault($, place, await recordFault($, scope, new StepFailed(endSteps.nameWaiting, error), place))
    return null
  }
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
