// Whether the week holds new work back, and what waits for it. Whoever has to know asks here alone.
import type { EngineInterface } from 'claude-code'
import { isAnyWaiting } from '../core/due.ts'
import { type CalledFor, dearestRate, isUnderWay, toCome } from '../core/forecast.ts'
import { type OrderFacts, readFacts } from '../core/order.ts'
import { agentsFolder, briefFile, logFolder, planFile, workFile } from '../core/paths.ts'
import { isStage } from '../core/readers.ts'
import { asHelper, asLogLine, asPlan, asWork, type Helper, type LedgerEntry, type Plan } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { endAbove, isHeld, type WeekFacts } from '../core/week-stop.ts'
import { readWaiting } from '../events/due.ts'
import { findOutdated } from '../ops/end-review.ts'
import { findRunning } from './agents.ts'
import { readSettings } from './config.ts'
import { findLiveSession, type Live } from './holder.ts'
import { finalOf } from './last-reading.ts'
import { readOpen } from './ledger.ts'
import { readEntries, readJson, readLines, readText } from './store.ts'
import { readUsage } from './usage.ts'

/** How the week stands towards the person's stop. */
export interface WeekStand {
  readonly share: number
  readonly stop: number
  /** `null` where Claude Code gives none. */
  readonly resetsAt: string | null
  readonly continueAfterReset: boolean
  readonly isHeld: boolean
  /** Above the stop, the share at which what is left ends at most, or `null` where it does not fit. */
  readonly end: number | null
}

const waitsForPerson = { plugin: 'orchestra', key: 'waitsForPerson' } as const

/**
 * How the week stands now, or `null` where no share of it is known: before the first reply, and on an account without a
 * weekly window. Claude Code drops the window at the reset, so where the week held new agents before, none means that it
 * has begun anew. `agent` is the one somebody wants to start, `''` for one without a name, and is left out where nobody does.
 */
export async function readStand($: EngineInterface, scope: Scope, agent?: string): Promise<WeekStand | null> {
  const [week, { value: waits = null }] = await Promise.all([readUsage($), $.state.get(waitsForPerson)])
  if (week.kind !== 'read' && waits === null) return null
  const { percent: share, resetsAt } = week.kind === 'read' ? week : { percent: 0, resetsAt: null }
  const { inForce } = await readSettings($, scope)
  const stop = Number(inForce.usageStopPercent.value)
  const continueAfterReset = inForce.continueAfterReset.value === true
  const rest = share < stop ? unknown : await readRest($, scope, { percent: share, resetsAt }, agent)
  const facts: WeekFacts = { share, stop, continueAfterReset, waitsForPerson: waits, ...rest }
  const end = share < stop || stop === 100 ? null : endAbove(facts)
  return { share, stop, resetsAt, continueAfterReset, isHeld: isHeld(facts), end }
}

type Rest = Pick<WeekFacts, 'running' | 'toCome' | 'rate' | 'mayUseCredits'>

const unknown: Rest = { running: 0, toCome: null, rate: null, mayUseCredits: false }

/** What is left of the session. What rests on a file that cannot be read is not known. */
async function readRest(
  $: EngineInterface,
  scope: Scope,
  now: { readonly percent: number; readonly resetsAt: string | null },
  agent: string | undefined,
): Promise<Rest> {
  const live = await findLiveSession($, scope)
  if (live === null) return unknown
  const { work: name, folder, session } = live
  const [work, plan, agents, log, listed, ledger] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, logFolder(folder), asLogLine),
    findRunning($, name, folder),
    readOpen($, scope, name),
  ])
  const helpers = agents.items.map(({ value }) => value)
  const isWhole = agents.unreadable.length + listed.unreadable.length + ledger.unreadable.length === 0
  const own = plan.kind === 'found' ? plan.value : null
  const called =
    isWhole && work.kind === 'found'
      ? toCome({
          ...{ kind: work.value.kind, plan: own, session, helpers, final: await finalOf($, scope, { work: work.value, session, plan: own }) },
          outdated: await findOutdated($, scope, { work: work.value, session, plan: own, helpers, log: log.items }),
        })
      : null

  // Of several calls in one message, one that was let through has its record before Claude Code lists it.
  const starting = helpers.filter((one) => one.session === session.name && one.state === 'dispatched')
  const running = new Set([...listed.agents, ...starting].map((one) => one.name))
  if (agent !== undefined) running.delete(agent)
  const beside = called === null ? 0 : await countBeside($, live, { called, plan: own, helpers, starts: startsOf(ledger.items, agent) })
  return {
    running: running.size,
    toCome: called === null ? null : called.length + beside,
    rate: isWhole && log.unreadable.length === 0 ? dearestRate(log.items, helpers, session.name, now) : null,
    mayUseCredits: session.mayUseCredits === true,
  }
}

/**
 * The agents that wait for the week or, since the person's stop, to be sent out again, each once however many entries it
 * has, and the one somebody asks for now where none of the entries is its own. So whoever asks reckons with the same
 * number, and nothing is named as free that would be held again. `''` stands for one without a name, of which each entry is another.
 */
function startsOf(entries: readonly LedgerEntry[], asked: string | undefined): readonly string[] {
  const held = entries
    .filter(({ trigger }) => trigger === 'reset' || trigger === 'go-on')
    .filter(({ kind }) => kind === 'dispatch' || kind === 'message')
    .map(({ agent = '' }) => agent)
  const starts = held.filter((agent, index) => agent === '' || held.indexOf(agent) === index)
  return asked === undefined || starts.includes(asked) ? starts : [...starts, asked]
}

/**
 * How many of these starts the plan does not count among those to come. Each place of the plan takes one agent, and one of a
 * stage whose item it does not know takes whoever has its job on the item of a stage.
 */
async function countBeside(
  $: EngineInterface,
  live: Live,
  {
    called,
    plan,
    helpers,
    starts,
  }: { readonly called: readonly CalledFor[]; readonly plan: Plan | null; readonly helpers: readonly Helper[]; readonly starts: readonly string[] },
): Promise<number> {
  const left = [...called]
  const stages = new Set((plan?.items ?? []).filter((one) => isStage(one) && one.stage !== 'slice').map(({ id }) => id))
  for (const agent of starts) {
    const own = helpers.find(({ name }) => name === agent)
    // A place that this agent fills already is not among them.
    if (own !== undefined && (isUnderWay(own) || own.report !== null)) continue
    const order = await orderOf($, live, agent)
    const isIts = (item: string | null): boolean => item === (order?.item ?? null) || (item === null && stages.has(order?.item ?? ''))
    const place = left.findIndex(({ item, job }) => job === order?.job && isIts(item))
    if (place !== -1) left.splice(place, 1)
  }
  return starts.length - (called.length - left.length)
}

/** What the order of this agent says, or `null` where it has none that can be read. */
export async function orderOf($: EngineInterface, { folder }: Live, agent: string): Promise<OrderFacts | null> {
  const order = await readText($, briefFile(folder, agent))
  return order.kind === 'found' ? readFacts(order.value, agent) : null
}

/**
 * Keeps, at or above the stop, whether the week held new agents: they then wait for the person once it has begun anew. A
 * session that goes on above the stop waits for nobody.
 */
export async function noteStand($: EngineInterface, stand: WeekStand): Promise<void> {
  if (stand.share >= stand.stop) await $.state.set(waitsForPerson, stand.isHeld ? stand.share : null)
}

/**
 * Whether new agents are held now. An entry of the ledger with the trigger `reset` is due exactly where this gives
 * `false`.
 */
export async function isWeekHeld($: EngineInterface, scope: Scope): Promise<boolean> {
  return (await readStand($, scope))?.isHeld === true
}

/** Whether the week holds and something waits for its end. */
export async function holdsWorkBack($: EngineInterface, scope: Scope): Promise<boolean> {
  if (!(await isWeekHeld($, scope))) return false
  const live = await findLiveSession($, scope)
  return live !== null && isAnyWaiting(await readWaiting($, scope, live))
}
