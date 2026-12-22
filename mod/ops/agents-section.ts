// The section `Agents` of `status`: which agents of the work at hand run, which wait and why, and which were stopped or
// failed and were not taken up. It goes by events alone, as the records and `$.state` hold them, and writes nothing.
import type { EngineInterface } from 'claude-code'
import { findOpenSession, minutesBetween } from '../core/holder.ts'
import { findJob, jobWord } from '../core/jobs.ts'
import { modelOf } from '../core/model.ts'
import { succeedsIn } from '../core/order.ts'
import { agentsFolder, briefFile, briefsFolder, ledgerFolder, reportPage, workFolder } from '../core/paths.ts'
import { asHelper, asLedgerLine, type Helper, type LedgerEntry, openEntries, type Work } from '../core/records.ts'
import type { Gathered, Scope, Section } from '../core/types.ts'
import { runs } from '../io/agents.ts'
import type { Settings } from '../io/config.ts'
import { readHeld } from '../io/holder.ts'
import { readEntries, readLines, readText, reach } from '../io/store.ts'
import { statusTexts } from '../text/status.ts'

/** The kinds of ledger entry this section names, as agents that wait; the section `waiting` names every other. */
export const agentKinds: readonly string[] = ['dispatch', 'message']

export function agentsSection(
  $: EngineInterface,
  works: Promise<Gathered<Work>>,
  settings: Promise<Settings>,
): Section {
  return { name: 'agents', lines: (scope) => describeAgents($, scope, works, settings) }
}

/**
 * The agents of the work this folder holds. In a conversation that does not hold the folder the records count as they
 * stand, since the other process's agents are not in this one's list. A record or an order that cannot be read costs its
 * own line alone; the health block names it.
 */
async function describeAgents(
  $: EngineInterface,
  scope: Scope,
  works: Promise<Gathered<Work>>,
  settings: Promise<Settings>,
): Promise<readonly string[]> {
  const [held, { items }] = await Promise.all([readHeld($, scope), works])
  if (held.kind !== 'found') return []
  const work = items.find(({ name }) => name === held.value.work)
  if (work === undefined) return []
  const folder = workFolder(scope.place.roots, work.name)
  const isOurs = held.value.conversation === scope.place.conversation
  const [records, ledger, successors, { layers }, now] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, ledgerFolder(folder), asLedgerLine),
    findSuccessors($, folder),
    settings,
    $.clock.now(),
  ])
  const named = modelOf(layers, false).effort
  const isStopped = (findOpenSession(work)?.stoppedAt ?? null) !== null
  const running: string[] = []
  const ended: string[] = []
  /** Whether a line names an agent that no longer runs and that nobody took up. */
  let isLeft = false
  for (const { value: record } of records.items) {
    const word = wordOf(record)
    const { name } = record
    const successor = successors.get(name) ?? null
    const isRunning = isOurs ? await runs($, record) : isUnderWay(record)
    if (isRunning) {
      // Another conversation's record holds the time of its last write, which is not its agent's last event.
      const last = isOurs ? await lastHeard($, record) : null
      const { model = null, effort = null } = record
      running.push(
        statusTexts.running({
          name,
          word,
          model,
          effort: effort === null || String(effort) === named ? null : String(effort),
          quiet: last === null ? null : minutesBetween(last, now),
        }),
      )
    } else if (record.state === 'stopped' || isUnderWay(record)) {
      // One whose record says it runs and that runs no more was stopped by the end of its process.
      ended.push(statusTexts.stoppedAgent(name, word, successor))
      isLeft ||= successor === null
    } else if (record.state === 'failed' && successor === null) {
      ended.push(statusTexts.failedAgent(name, word))
      isLeft = true
    } else if (record.state === 'ended' && successor === null && !hasReportOfRound(folder, record)) {
      ended.push(statusTexts.endedUnreported(name, word))
      isLeft = true
    }
  }
  const waiting = openEntries(ledger.items).flatMap((entry) => describeEntry(entry, isStopped))
  // While the stop stands the section on the work says how to go on, and Claude in another conversation cannot.
  const isForClaude = isLeft && isOurs && !isStopped
  const lines = [...running, ...waiting, ...ended, ...(isForClaude ? [statusTexts.goOnWithLeft] : [])]
  if (lines.length === 0) return []
  return [isOurs ? statusTexts.agentsHeading : statusTexts.agentsElsewhere(held.value.title), ...lines]
}

const isUnderWay = ({ state }: Helper): boolean => state === 'dispatched' || state === 'running'

/** Whether the record names the report of its present round, which an end without the call leaves out. */
const hasReportOfRound = (folder: string, { name, report, rounds = 1 }: Helper): boolean =>
  report === reportPage(folder, name, rounds)

/** The word a person reads for the agent's job, or `null` where its record names none this release knows. */
function wordOf({ job = null }: Helper): string | null {
  const found = findJob(job ?? '')
  return found.kind === 'job' ? jobWord(found.job) : null
}

/**
 * A dispatch or a message that waits, with what it waits for. One held for the stop waits for nobody once the stop is
 * lifted, until the coordinator makes it again. Each other entry is the section `waiting`'s.
 */
function describeEntry(entry: LedgerEntry, isStopped: boolean): readonly string[] {
  const { kind } = entry
  const agent = entry.agent ?? null
  const trigger = entry.trigger ?? null
  const isLifted = trigger === 'go-on' && !isStopped
  if (kind === 'dispatch') {
    return [isLifted ? statusTexts.startsAgain(agent) : statusTexts.waitsToStart(agent, trigger)]
  }
  if (kind === 'message') return [isLifted ? statusTexts.sentAgain(agent) : statusTexts.messageWaits(agent, trigger)]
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

/**
 * Each agent that an order takes up, with the name of the order's agent: the first block of a successor's order holds the
 * line that names the agent it follows. An order counts whether it was dispatched or not, and one that cannot be read
 * names none. Of two that take up one agent's work, the newest is named, as the numbers of the names count.
 */
async function findSuccessors($: EngineInterface, folder: string): Promise<ReadonlyMap<string, string>> {
  const listed = await reach($, briefsFolder(folder), $.fs.list(briefsFolder(folder)))
  const names = (listed.kind === 'found' ? listed.value : [])
    .map(({ name }) => name)
    .filter((name) => name.endsWith('.md'))
    .map((file) => file.slice(0, -'.md'.length))
    .sort((one, other) => one.localeCompare(other, 'en', { numeric: true }))
  const follows = async (name: string): Promise<readonly [string, string][]> => {
    const found = await readText($, briefFile(folder, name))
    const earlier = found.kind === 'found' ? succeedsIn(found.value) : null
    return earlier === null ? [] : [[earlier, name]]
  }
  return new Map((await Promise.all(names.map(follows))).flat())
}
