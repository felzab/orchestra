// The section `Agents` of `status`: which agents of the work at hand run, which wait and why, and which were stopped or
// failed and were not taken up. It goes by events alone, as the records and `$.state` hold them, and writes nothing.
import type { AgentInfo, EngineInterface } from 'claude-code'
import { isUnderWay } from '../core/forecast.ts'
import { findOpenSession, minutesBetween } from '../core/holder.ts'
import { modelOf } from '../core/model.ts'
import { readFacts } from '../core/order.ts'
import { agentsFolder, ledgerFolder, planFile, reportPage, workFolder } from '../core/paths.ts'
import { asHelper, asLedgerLine, asPlan, type Helper, type LedgerEntry, openEntries, type Work } from '../core/records.ts'
import type { Call, Gathered, Section } from '../core/types.ts'
import { hasEnded, readOrders, runs } from '../io/agents.ts'
import type { Settings } from '../io/config.ts'
import { readHeld } from '../io/holder.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { statusTexts } from '../text/status.ts'

/** The kinds of ledger entry this section names, as agents that wait; the section `waiting` names every other. */
export const agentKinds: readonly string[] = ['dispatch', 'message']

/** The item in the order of whoever reads a session's plan for savings, which stands in no plan. */
export const savingsItem = (session: string): string => `${session}-SAVINGS`

/** Whether the entry is what such a reader proposed, by the name its order gave it. What else it found is no proposal. */
export const isSavingsProposal = ({ class: weight, from = '' }: LedgerEntry): boolean =>
  weight === 'optional' && /^\S+-SAVINGS-READ-PLAN(?:-\d+)? /.test(from)

export function agentsSection(
  $: EngineInterface,
  works: Promise<Gathered<Work>>,
  settings: Promise<Settings>,
): Section {
  return { name: 'agents', lines: (call) => describeAgents($, call, works, settings) }
}

/**
 * The agents of the work this folder holds. In a conversation that `held/` does not name, one after a clear among them,
 * it says nothing: Claude Code's own list names its agents. A record or an order that cannot be read costs its own line
 * alone; the health block names it.
 */
async function describeAgents(
  $: EngineInterface,
  call: Call,
  works: Promise<Gathered<Work>>,
  settings: Promise<Settings>,
): Promise<readonly string[]> {
  const [held, { items }] = await Promise.all([readHeld($, call), works])
  if (held.kind !== 'found' || held.value.conversation !== call.place.conversation) return []
  const work = items.find(({ name }) => name === held.value.work)
  if (work === undefined) return []
  const folder = workFolder(call.place.roots, work.name)
  const isPlain = call.caller === 'person'
  const [records, ledger, orders, { layers }, now, nameOf] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, ledgerFolder(folder), asLedgerLine),
    readOrders($, folder),
    settings,
    $.clock.now(),
    isPlain ? readNames($, folder) : (name: string) => name,
  ])
  // An order that cannot be read names nobody. Of two that take up one agent's work, the newest is named.
  const successors = new Map(
    orders.items.flatMap(({ name, succeeds }) => (succeeds === null ? [] : [[succeeds, name]])),
  )
  const named = modelOf(layers).effort
  const isStopped = (findOpenSession(work)?.stoppedAt ?? null) !== null
  const running: string[] = []
  const ended: string[] = []
  /** Whether a line names an agent that no longer runs and that nobody took up. */
  let isLeft = false
  for (const { value: record } of records.items) {
    // What the person reads in place of the name says the job already.
    const name = isPlain ? atStart(nameOf(record.name)) : record.name
    const job = isPlain ? null : (record.job ?? null)
    const taker = successors.get(record.name) ?? null
    const successor = taker !== null && isPlain ? statusTexts.anotherAgent : taker
    const isAtWork = await runs($, record)
    // A new order takes the place of one that was cut off, and `plan-show` and the end of a turn name it while it is due.
    if (!isAtWork && record.item === savingsItem(record.session)) continue
    if (isAtWork) {
      const [last, listed] = await Promise.all([lastHeard($, record), $.agent.list()])
      const { model = null, effort = null } = record
      running.push(
        statusTexts.running({
          name,
          job,
          model,
          effort: effort === null || String(effort) === named ? null : String(effort),
          waitsFor: waitsFor(listed, record.agentId ?? null),
          quiet: last === null ? null : minutesBetween(last, now),
        }),
      )
    } else if (record.state === 'stopped' || isUnderWay(record)) {
      // One whose record says it runs and that runs no more was stopped by the end of its process.
      ended.push(statusTexts.stoppedAgent(name, job, successor))
      isLeft ||= successor === null
    } else if (record.state === 'failed' && successor === null && !hasReportOfRound(folder, record)) {
      ended.push(statusTexts.failedAgent(name, job))
      isLeft = true
    } else if (record.state === 'ended' && successor === null && !hasReportOfRound(folder, record)) {
      ended.push(statusTexts.endedUnreported(name, job))
      isLeft = true
    }
  }
  const waiting = openEntries(ledger.items).flatMap((entry) => describeEntry(entry, isStopped, isPlain ? nameOf : null))
  // While the stop stands the section on the work says how to go on.
  const lines = [...running, ...waiting, ...ended, ...(isLeft && !isStopped ? [statusTexts.goOnWithLeft] : [])]
  return lines.length === 0 ? [] : [statusTexts.agentsHeading, ...lines]
}

/**
 * What the agent waits for once its turn is over, or `null` for one at work. Claude Code says `waiting` of both and names
 * the agent that sent out another beside that one.
 */
export function waitsFor(listed: readonly AgentInfo[], agentId: string | null): 'command' | 'agent' | null {
  if (!listed.some(({ id, status }) => id === agentId && status === 'waiting')) return null
  return listed.some(({ parentId, status }) => parentId === agentId && !hasEnded(status)) ? 'agent' : 'command'
}

const atStart = (words: string): string => `${words.slice(0, 1).toUpperCase()}${words.slice(1)}`

/**
 * What the person who typed `status` reads in place of an agent's name: what it does and for which part of the plan, by its
 * record or, where it has not started, by its order.
 */
export async function readNames($: EngineInterface, folder: string): Promise<(name: string) => string> {
  const [records, orders, plan] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readOrders($, folder),
    readJson($, planFile(folder), asPlan),
  ])
  const items = plan.kind === 'found' ? (plan.value.items ?? []) : []
  const ordered = new Map(orders.items.map(({ name, text }) => [name, readFacts(text, name)]))
  return (name) => {
    const known = records.items.find(({ value }) => value.name === name)?.value ?? ordered.get(name)
    return statusTexts.agentFor(known?.job ?? null, items.find(({ id }) => id === known?.item)?.title ?? null)
  }
}

/** Whether the record names the report of its present round, which an end without the call leaves out. */
export const hasReportOfRound = (folder: string, { name, report, rounds = 1 }: Helper): boolean =>
  report === reportPage(folder, name, rounds)

/**
 * A dispatch or a message that waits, with what it waits for. Once the stop is lifted, one held for it waits for the week
 * or for nobody, until the coordinator makes it again. Each other entry is the section `waiting`'s. `plainly` gives what
 * the person who typed the command reads for a name, and is `null` where Claude called.
 */
function describeEntry(
  entry: LedgerEntry,
  isStopped: boolean,
  plainly: ((name: string) => string) | null,
): readonly string[] {
  const { kind } = entry
  const id = plainly === null ? entry.id : null
  const inside = plainly === null ? (entry.agent ?? null) : plainly(entry.agent ?? '')
  // The line of a dispatch begins with it.
  const agent = plainly !== null && kind === 'dispatch' ? atStart(plainly(entry.agent ?? '')) : inside
  const trigger = entry.trigger ?? null
  const isLifted = trigger === 'go-on' && !isStopped
  if (kind === 'dispatch') {
    return [isLifted ? statusTexts.startsAgain(id, agent) : statusTexts.waitsToStart(id, agent, trigger)]
  }
  if (kind === 'message') return [isLifted ? statusTexts.sentAgain(id, agent) : statusTexts.messageWaits(id, agent, trigger)]
  return []
}

/**
 * When the agent was last heard from, in milliseconds: the later of its record's `lastEventAt` and the time this process
 * keeps in `$.state`, or its dispatch where neither is known.
 */
async function lastHeard($: EngineInterface, record: Helper): Promise<number | null> {
  const { agentId = null, lastEventAt = null, dispatchedAt = null } = record
  const kept =
    agentId === null
      ? null
      : ((await $.state.get({ plugin: 'orchestra', key: 'lastEventAt', id: agentId })).value ?? null)
  const times = [lastEventAt, kept, dispatchedAt].filter((at) => at !== null).map((at) => Date.parse(at))
  const known = times.filter((at) => !Number.isNaN(at))
  return known.length === 0 ? null : Math.max(...known)
}
