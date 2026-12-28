// The section `Agents` of `status`: which agents of the work at hand run, which wait and why, and which were stopped or
// failed and were not taken up. It goes by events alone, as the records and `$.state` hold them, and writes nothing.
import type { AgentInfo, EngineInterface } from 'claude-code'
import { findOpenSession, minutesBetween } from '../core/holder.ts'
import { modelOf } from '../core/model.ts'
import { agentsFolder, ledgerFolder, workFolder } from '../core/paths.ts'
import { asHelper, asLedgerLine, type Helper, type LedgerEntry, openEntries, type Work } from '../core/records.ts'
import type { WaitsFor } from '../core/silence.ts'
import type { Call, Gathered, Section } from '../core/types.ts'
import { hasEnded, isUnderWay, runs } from '../io/agents.ts'
import type { Settings } from '../io/config.ts'
import { readHeld } from '../io/holder.ts'
import { readEntries, readLines } from '../io/store.ts'
import { statusTexts } from '../text/status.ts'

/** The kinds of ledger entry this section names, as agents that wait; the section `waiting` names every other. */
export const agentKinds: readonly string[] = ['dispatch', 'message']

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
  const [{ running, ended }, ledger, { layers }] = await Promise.all([findAgents($, folder), readLines($, ledgerFolder(folder), asLedgerLine), settings])
  const named = modelOf(layers).effort
  const isStopped = (findOpenSession(work)?.stoppedAt ?? null) !== null
  // The person reads what an agent does in place of its name.
  const nameOf = (name: string): string => (isPlain ? atStart(statusTexts.anAgent) : name)
  const runningLines = running.map(({ record, waitsFor, quiet }) => {
    const { name, model = null, effort = null } = record
    return statusTexts.running({ name: nameOf(name), model, effort: effort === null || String(effort) === named ? null : String(effort), waitsFor, quiet })
  })
  const endedLines = ended.map(({ record: { name }, how, successor }) => {
    if (how === 'failed') return statusTexts.failedAgent(nameOf(name))
    return statusTexts.stoppedAgent(nameOf(name), successor !== null && isPlain ? statusTexts.anotherAgent : successor)
  })
  const isLeft = ended.some(({ successor }) => successor === null)
  const waiting = openEntries(ledger.items).flatMap((entry) => describeEntry(entry, isStopped, isPlain))
  // While the stop stands the section on the work says how to go on.
  const lines = [...runningLines, ...waiting, ...endedLines, ...(isLeft && !isStopped ? [statusTexts.goOnWithLeft] : [])]
  return lines.length === 0 ? [] : [statusTexts.agentsHeading, ...lines]
}

/** An agent at work: what it waits for once its turn is over, and the minutes since it was last heard from, `null` where no time is known. */
interface AtWork {
  readonly record: Helper
  readonly waitsFor: WaitsFor
  readonly quiet: number | null
}

/** An agent that broke off before it answered, and who takes its work up, where anybody does. */
interface BrokenOff {
  readonly record: Helper
  readonly how: 'stopped' | 'failed'
  readonly successor: string | null
}

/** The agents of a work that run, and those that broke off. `isWhole` is whether each of their records could be read. */
export async function findAgents(
  $: EngineInterface,
  folder: string,
): Promise<{ readonly running: readonly AtWork[]; readonly ended: readonly BrokenOff[]; readonly isWhole: boolean }> {
  const [records, ledger, now] = await Promise.all([readEntries($, agentsFolder(folder), asHelper), readLines($, ledgerFolder(folder), asLedgerLine), $.clock.now()])
  // One that waits to start takes up the work too. Of two that do, the newest is named, by the number in its name.
  const sent = [...records.items.map(({ value }) => value), ...openEntries(ledger.items).map(({ agent: name = '', errand }) => ({ name, errand }))]
  const successors = new Map(
    sent
      .toSorted((one, other) => one.name.localeCompare(other.name, 'en', { numeric: true }))
      .map(({ name, errand }) => [errand?.succeeds ?? null, name]),
  )
  const running: AtWork[] = []
  const ended: BrokenOff[] = []
  for (const { value: record } of records.items) {
    const successor = successors.get(record.name) ?? null
    const isAtWork = await runs($, record)
    if (isAtWork) {
      const [last, listed] = await Promise.all([lastHeard($, record), $.agent.list()])
      running.push({ record, waitsFor: waitsFor(listed, record.agentId ?? null), quiet: last === null ? null : minutesBetween(last, now) })
    } else if (record.state === 'stopped' || isUnderWay(record)) {
      // One whose record says it runs and that runs no more was stopped by the end of its process.
      ended.push({ record, how: 'stopped', successor })
    } else if (record.state === 'failed' && successor === null) {
      ended.push({ record, how: 'failed', successor })
    }
  }
  return { running, ended, isWhole: records.unreadable.length === 0 }
}

/**
 * What the agent waits for once its turn is over, or `null` for one at work. Claude Code says `waiting` of both and names
 * the agent that sent out another beside that one.
 */
export function waitsFor(listed: readonly AgentInfo[], agentId: string | null): WaitsFor {
  if (!listed.some(({ id, status }) => id === agentId && status === 'waiting')) return null
  return listed.some(({ parentId, status }) => parentId === agentId && !hasEnded(status)) ? 'agent' : 'command'
}

const atStart = (words: string): string => `${words.slice(0, 1).toUpperCase()}${words.slice(1)}`

/**
 * A dispatch or a message that waits, with what it waits for. Once the stop is lifted, one held for it waits for the week
 * or for nobody, until Claude makes it again. Each other entry is the section `waiting`'s.
 */
function describeEntry(entry: LedgerEntry, isStopped: boolean, isPlain: boolean): readonly string[] {
  const { kind, agent: name = '' } = entry
  const trigger = entry.trigger ?? null
  const id = isPlain ? null : entry.id
  const agent = isPlain ? statusTexts.anAgent : name
  const isLifted = trigger === 'go-on' && !isStopped
  if (kind === 'dispatch') {
    // The line begins with it.
    const first = isPlain ? atStart(agent) : agent
    return [isLifted ? statusTexts.startsAgain(id, first) : statusTexts.waitsToStart(id, first, trigger)]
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
