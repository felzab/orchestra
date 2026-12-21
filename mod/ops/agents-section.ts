// The section `Agents` of `status`: which agents of the work at hand run, which wait and why, and which were stopped or
// failed and were not taken up. It goes by events alone, as the records and `$.state` hold them, and writes nothing.
import type { EngineInterface } from 'claude-code'
import { minutesBetween } from '../core/holder.ts'
import { findJob, jobWord } from '../core/jobs.ts'
import { modelOf } from '../core/model.ts'
import { agentsFolder, briefsFolder, ledgerFolder, workFolder } from '../core/paths.ts'
import { asHelper, asLedgerLine, type Helper, type LedgerEntry, openEntries, type Work } from '../core/records.ts'
import type { Gathered, Scope, Section } from '../core/types.ts'
import { runs } from '../io/agents.ts'
import type { Settings } from '../io/config.ts'
import { readHeld } from '../io/holder.ts'
import { readEntries, readLines, readText, reach } from '../io/store.ts'
import { briefTexts } from '../text/brief.ts'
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
  const running: string[] = []
  const ended: string[] = []
  for (const { value: record } of records.items) {
    const word = wordOf(record)
    const isRunning = isOurs ? await runs($, record) : isUnderWay(record)
    if (isRunning) {
      const last = await lastHeard($, record)
      const { model = null, effort = null } = record
      running.push(
        statusTexts.running({
          name: record.name,
          word,
          model,
          effort: effort === null || String(effort) === named ? null : String(effort),
          quiet: last === null ? null : minutesBetween(last, now),
        }),
      )
    } else if (record.state === 'stopped' || isUnderWay(record)) {
      // One whose record says it runs and that runs no more was stopped by the end of its process.
      ended.push(statusTexts.stoppedAgent(record.name, word, successors.get(record.name) ?? null))
    } else if (record.state === 'failed' && !successors.has(record.name)) {
      ended.push(statusTexts.failedAgent(record.name, word))
    }
  }
  const lines = [...running, ...openEntries(ledger.items).flatMap(describeEntry), ...ended]
  if (lines.length === 0) return []
  return [isOurs ? statusTexts.agentsHeading : statusTexts.agentsElsewhere(held.value.title), ...lines]
}

const isUnderWay = ({ state }: Helper): boolean => state === 'dispatched' || state === 'running'

/** The word a person reads for the agent's job, or `null` where its record names none this release knows. */
function wordOf({ job = null }: Helper): string | null {
  const found = findJob(job ?? '')
  return found.kind === 'job' ? jobWord(found.job) : null
}

/** A dispatch or a message that waits, with what it waits for. Each other entry is the section `waiting`'s. */
function describeEntry({ kind, agent, trigger }: LedgerEntry): readonly string[] {
  if (kind === 'dispatch') return [statusTexts.waitsToStart(agent ?? null, trigger ?? null)]
  if (kind === 'message') return [statusTexts.messageWaits(agent ?? null, trigger ?? null)]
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
 * names none.
 */
async function findSuccessors($: EngineInterface, folder: string): Promise<ReadonlyMap<string, string>> {
  const listed = await reach($, briefsFolder(folder), $.fs.list(briefsFolder(folder)))
  const names = (listed.kind === 'found' ? listed.value : [])
    .map(({ name }) => name)
    .filter((name) => name.endsWith('.md'))
    .sort()
  const prefix = briefTexts.succeeds('')
  const follows = async (name: string): Promise<readonly [string, string][]> => {
    const found = await readText($, `${briefsFolder(folder)}/${name}`)
    if (found.kind !== 'found') return []
    const [header = ''] = found.value.split('\n\n')
    const line = header.split('\n').find((one) => one.startsWith(prefix))
    return line === undefined ? [] : [[line.slice(prefix.length), name.slice(0, -'.md'.length)]]
  }
  return new Map((await Promise.all(names.map(follows))).flat())
}
