// The end of whoever checks the work. Its last message is its answer, which is filed as it stands and reaches Claude whole.
// One that ends with an error is recorded as failed, with no word of the error. After `/orchestra:stop finish` the last end
// tells the person, by Claude's reply and by a notification, that they can change the account now.
import type { AgentReportInput, AgentReportResult, EngineInterface } from 'claude-code'
import { answerOfReader, isReader } from '../core/check.ts'
import { StepFailed } from '../core/fault.ts'
import { reportFile, reportPage, workFolder } from '../core/paths.ts'
import { asHelper, asReport, type Report } from '../core/records.ts'
import { renderReport } from '../core/report.ts'
import { timeAt } from '../core/time.ts'
import type { GoingOn, Scope, Unreadable, Written } from '../core/types.ts'
import { findListed, findRunning, findStarted, isUnderWay, recordFile } from '../io/agents.ts'
import { orFault, type StepAt } from '../io/fault.ts'
import { readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { makeScope, scopeFor } from '../io/scope.ts'
import { changeJson, readJson, writeJson, writeText } from '../io/store.ts'
import { isWeekHeld } from '../io/week-held.ts'
import { nameFile } from '../io/work.ts'
import { workFiles } from '../io/work-files.ts'
import { maskWords } from '../io/words.ts'
import { readRecord } from '../io/work-record.ts'
import { commitOfRound } from '../ops/check-order.ts'
import { checkTexts } from '../text/check.ts'
import { endSteps, endTexts } from '../text/report.ts'
import { stopTexts } from '../text/stop.ts'
import { watchTexts } from '../text/watch.ts'
import { startWritten } from './dispatch.ts'
import { endMoved } from './search-limit.ts'

/** The agent whose end this is, in its own work. */
interface Ending {
  readonly scope: Scope
  /** Its work, and the work's folder. */
  readonly work: string
  readonly folder: string
  readonly name: string
  readonly round: number
  readonly agentId: string
  /** Where a step runs that costs the end nothing else where it breaks. */
  readonly place: StepAt
  /** Whether it only ended its turn, so that it may wait for a command of its own. */
  readonly mayWait: boolean
}

/**
 * What the agent's parent receives: of whoever checks the program's own text, and of any other agent what `goOn` gives. A
 * fault of the handler's, before `goOn` or after it, leaves the end as Claude Code made it.
 */
export async function answerReport(
  $: EngineInterface,
  e: AgentReportInput,
  run: GoingOn<AgentReportInput, AgentReportResult>,
): Promise<AgentReportResult> {
  // One that is stopped before its first request ends while its start may still be written down.
  await startWritten(e.agentId)
  const found = await findStarted($, e.agentId)
  if (found.kind === 'unreadable') throw new StepFailed(endSteps.findAgent, new Error(found.file.cause))
  if (found.kind === 'missing') return run.goOn(e)
  const { work, name, conversation: dispatcher } = found.value
  const scope = scopeFor($, await makeScope($, run), dispatcher)
  run.know(scope)
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, recordFile(folder, name), asHelper)
  if (record.kind === 'unreadable') throw new StepFailed(endSteps.readRecord, new Error(record.file.cause))
  if (record.kind === 'missing') return run.goOn(e)
  const round = record.value.rounds ?? 1
  const stored = await readJson($, reportFile(folder, name, round), asReport)
  // An end by error needs no answer, and a fault here would pass on Claude Code's end, which holds the error's text.
  if (stored.kind === 'unreadable' && e.status !== 'failed') {
    throw new StepFailed(endSteps.readAnswer, new Error(stored.file.cause))
  }

  const beneath = await run.goOn(e)
  // A hook beneath took the end, and the program has nothing to add to what nobody receives.
  if (beneath.consumed !== undefined) return beneath
  const place: StepAt = { event: 'agent.report', agentId: e.agentId, scope, signal: scope.signal }
  const ending: Ending = { scope, work, folder, name, round, agentId: e.agentId, place, mayWait: e.status === 'completed' }
  const page = reportPage(folder, name, round)

  if (e.status !== 'completed') {
    // One that a command of its own woke after its answer has answered all the same.
    if (stored.kind === 'found') return closeEnd($, ending, { state: 'reported', report: page }, { text: endTexts.answerStands(name, page) })
    // The error's text is the platform's, and the record, the log and the text here hold none of it. The text stands
    // before anything is written, and `closeEnd` throws nothing, so that no fault passes on Claude Code's end.
    const text = e.status === 'failed' ? endTexts.failed(name) : endTexts.stopped(name)
    return closeEnd($, ending, { state: e.status, report: null }, { text, isContinued: true })
  }
  // One that a command of its own wakes ends again. A longer text is its answer then, and a shorter one, such as "my report
  // stands", comes behind the one before.
  const commit = await commitOfRound($, scope, folder, name, round)
  const before = stored.kind === 'found' ? stored.value.unstructured : ''
  const answer = e.text.length < before.length ? `${before}\n\n${e.text}` : e.text
  const filed = await fileAnswer($, ending, answer, commit)
  if (filed === null) return { text: endTexts.notKept(name) }
  const answered = endTexts.answered(name, filed, page)
  const whatNext = isReader(record.value) ? await sayWhatNext($, ending) : null
  return closeEnd($, ending, { state: 'reported', report: page }, { text: whatNext === null ? answered : `${answered}\n\n${whatNext}` })
}

/** What to do with the points of whoever read how the work is made, once they are filed, or `null` where this round names none. */
async function sayWhatNext($: EngineInterface, { scope, work, folder, name, round }: Ending): Promise<string | null> {
  const [{ items }, found] = await Promise.all([workFiles($, folder).reports(), readRecord($, scope, work)])
  const isAnswer = answerOfReader(name, items.map(({ value }) => value))?.round === round
  return isAnswer && found.kind === 'found' ? checkTexts.correct(found.work.kind) : null
}

/** What an end says, which `closeEnd` tells. */
interface Said {
  readonly text: string
  readonly isContinued?: boolean
}

type Change = { readonly state: 'reported' | 'stopped' | 'failed'; readonly report: string | null }

/**
 * The one way an end goes: it writes the record, and gives `text` with what follows it, which is nothing where another
 * conversation took the folder. That is first how many of the agent's commands were stopped, which are none where it may
 * wait for one: that goes on and starts it again. Where a session is open and no stop of the person's stands, it is that a
 * message continues the agent where `isContinued`, and the line on the dispatches that wait for a free place; after
 * `/orchestra:stop finish`, what `whileStopped` gives. The last end after such a stop notifies the person too. It throws
 * nothing.
 */
async function closeEnd($: EngineInterface, ending: Ending, change: Change, said: Said): Promise<AgentReportResult> {
  const { text, isContinued = false } = said
  const count = ending.mayWait ? null : await orFault($, ending.place, watchTexts.stopMoved, () => endMoved($, ending.agentId))
  if (await settle($, ending, change)) return { text }
  const { stands, lines, isLast } = await whileStopped($, ending)
  const own = stands === false && isContinued ? `${text} ${endTexts.continues}` : text
  const waiting = stands === false ? await waitingLine($, ending) : null
  // The person is notified by the program itself, and what comes of it changes nothing: the reply tells them too.
  if (isLast === true) {
    await $.tool
      .call({ tool: 'PushNotification', message: endTexts.canChangeNow, status: 'proactive' })
      .catch(() => null)
  }
  const stopped = count === null || count === 0 ? null : watchTexts.stopped(count)
  return { text: [own, stopped, ...lines, waiting].filter((line) => line !== null).join('\n') }
}

/**
 * What an end adds while the person's stop stands: whether it stands, and the lines. It is `null` where that is not known,
 * and where no session is open, as behind the closing message, since no agent is to go on or start then.
 */
interface WhileStopped {
  readonly stands: boolean | null
  readonly lines: readonly string[]
  readonly isLast?: true
}

/**
 * What the end of an agent adds while the person's stop stands in its work: nothing under a plain one, and at the last end
 * after `/orchestra:stop finish`, whoever stopped the agent, what the coordinator does and tells the person. Where `work.json`
 * cannot be read, it names the file and claims no stop. It throws nothing, since `readRecord` answers every failure: where
 * the look for other agents breaks, that is one fault, and the end says that nobody can tell whether one still works.
 */
async function whileStopped($: EngineInterface, ending: Ending): Promise<WhileStopped> {
  const found = await readRecord($, ending.scope, ending.work)
  if (found.kind === 'unreadable') return { stands: null, lines: [nameFile(found.file)] }
  if (found.kind !== 'found' || found.session === null) return { stands: null, lines: [] }
  const { session } = found
  if (session.stoppedAt === null) return { stands: false, lines: [] }
  if (session.isSwitching !== true) return { stands: true, lines: [] }
  const others = await orFault($, ending.place, endSteps.countRunning, () => findOther($, ending))
  if (others === null) return { stands: true, lines: [endTexts.notCounted] }
  if (others.kind === 'unreadable') return { stands: true, lines: [nameFile(others.file), endTexts.notCounted] }
  if (others.isAtWork) return { stands: true, lines: [] }
  return { stands: true, lines: [endTexts.lastEnded(stopTexts.steps)], isLast: true }
}

/**
 * Whether an agent of orchestra's of this work still works besides the one whose end this is, by the rule of the stop.
 * One whose own end has written its record does not, though Claude Code may list it as running until that end is over, so
 * that of two ends close together the second counts the first as ended.
 */
async function findOther(
  $: EngineInterface,
  { work, folder, agentId, mayWait }: Ending,
): Promise<
  { readonly kind: 'known'; readonly isAtWork: boolean } | { readonly kind: 'unreadable'; readonly file: Unreadable }
> {
  const { agents, unreadable } = await findRunning($, work, folder)
  const [shut] = unreadable
  if (shut !== undefined) return { kind: 'unreadable', file: shut }
  // One that Claude Code lists as waiting for its own background work still works, whatever its record says.
  const waiting = new Set((await $.agent.list()).flatMap(({ id, status }) => (status === 'waiting' ? [id] : [])))
  for (const agent of agents) {
    // The one that ends here is still at work itself where it only waits for a command, which starts it again.
    if (agent.agentId === agentId && !(mayWait && waiting.has(agentId))) continue
    const record = await readJson($, recordFile(folder, agent.name), asHelper)
    if (record.kind === 'unreadable') return record
    if (record.kind === 'found' && !isUnderWay(record.value) && !waiting.has(agent.agentId)) continue
    return { kind: 'known', isAtWork: true }
  }
  return { kind: 'known', isAtWork: false }
}

/**
 * Files the agent's answer and its page beside it, with each key and token taken out, and gives it so. `commit` is the one
 * it looked at, or `null` where no commit holds the work. A file that cannot be written is a fault, so that the end then
 * goes on as Claude Code made it. `null` where another conversation took the folder, which is none.
 */
async function fileAnswer($: EngineInterface, { scope, folder, name, round }: Ending, answer: string, commit: string | null): Promise<string | null> {
  const { text } = await maskWords($, scope, answer)
  const report: Report = {
    name,
    round,
    at: timeAt(await $.clock.now()),
    ...(commit === null ? {} : { commit }),
    unstructured: text,
  }
  const filed = await writeJson($, scope, reportFile(folder, name, round), report)
  if (filed.kind === 'stopped') return null
  if (filed.kind !== 'written') throw new StepFailed(endSteps.writeAnswer, new Error(filed.kind))
  const shown = await writeText($, scope, reportPage(folder, name, round), renderReport(report))
  if (shown.kind !== 'written') throw new StepFailed(endSteps.writePage, new Error(shown.kind))
  return text
}

/**
 * Writes the record once at the end of a round, with the time the agent was last heard of, and adds the line of the log,
 * `reported` or `ended` with the state. It throws nothing: what breaks or cannot be written is recorded as one
 * fault, and the coordinator still receives the program's text of the end. It answers whether another conversation has
 * taken the folder, as the record's write says: the work is then that conversation's, and nothing more is written or
 * named here.
 */
async function settle($: EngineInterface, ending: Ending, change: Change): Promise<boolean> {
  const { scope, folder, name, round, agentId, place } = ending
  const isTaken = await orFault($, place, endSteps.writeRecord, async () => {
    const lastEventAt = await lastEventOf($, agentId)
    const tokens = await tokensOf($, agentId)
    const written = await changeJson($, scope, recordFile(folder, name), asHelper, (old) =>
      old === null ? null : { ...change, ...lastEventAt, ...tokens },
    )
    if (written.kind === 'stopped') return true
    const { state } = change
    const logged =
      state === 'reported'
        ? await logLine($, scope, 'reported', { agent: name, round })
        : await logLine($, scope, 'ended', { agent: name, round, state })
    await tellMissed($, place, [
      [endSteps.writeRecord, written],
      [endSteps.writeLog, logged],
    ])
    return false
  })
  return isTaken === true
}

/** The time the agent was last heard of, as `$.state` keeps it, as a change of the record, or none where none is kept. */
async function lastEventOf($: EngineInterface, agentId: string): Promise<{ readonly lastEventAt?: string }> {
  const { value } = await $.state.get({ plugin: 'orchestra', key: 'lastEventAt', id: agentId })
  return value === undefined ? {} : { lastEventAt: value }
}

/**
 * The tokens of the agent's conversation, as a change of the record, or none where Claude Code names no figure. It is asked at
 * the end, since the list drops an agent soon after, and throws nothing, since that end is to be recorded all the same.
 */
async function tokensOf($: EngineInterface, agentId: string): Promise<{ readonly tokens?: number }> {
  const agent = await findListed($, agentId).catch(() => undefined)
  return agent === undefined || agent.tokenCount === 0 ? {} : { tokens: agent.tokenCount }
}

/**
 * The line that names every dispatch that waits for a free place among the agents that run at once, the one that has waited
 * longest first, or `null` where none waits or the week holds new agents. It ends the text of the end itself, since Claude
 * Code takes no prompt from within it. A ledger that cannot be read costs the line alone, as one fault. It throws nothing.
 */
function waitingLine($: EngineInterface, ending: Ending): Promise<string | null> {
  const { scope, work, place } = ending
  return orFault($, place, endSteps.nameWaiting, async () => {
    const { items, unreadable } = await readOpen($, scope, work)
    const [shut] = unreadable
    if (shut !== undefined) throw new Error(shut.cause)
    const waiting = items.flatMap(({ kind, trigger, agent, id }) =>
      kind === 'dispatch' && trigger === 'slot' && agent !== undefined ? [{ agent, id }] : [],
    )
    return waiting.length === 0 || (await isWeekHeld($, scope)) ? null : endTexts.slotFree(waiting)
  })
}

/**
 * Records the first write that did not go through as one fault, since the end the coordinator receives is right all the
 * same. Where another conversation took the folder, nothing is amiss.
 */
async function tellMissed(
  $: EngineInterface,
  place: StepAt,
  writes: readonly (readonly [string, Written | null])[],
): Promise<void> {
  const missed = writes.find(
    ([, written]) => written !== null && written.kind !== 'written' && written.kind !== 'stopped',
  )
  if (missed === undefined) return
  const [step, written] = missed
  await orFault($, place, step, () => Promise.reject(new Error(written?.kind)))
}
