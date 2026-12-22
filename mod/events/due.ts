// What is due once a turn of the main conversation has ended.
import type { EngineInterface } from 'claude-code'
import { nameDue } from '../core/due.ts'
import { readFacts } from '../core/order.ts'
import { agentsFolder, logFolder, planFile, reportsFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { findRunning, readOrders } from '../io/agents.ts'
import { readAway } from '../io/away.ts'
import type { Live } from '../io/holder.ts'
import { enter, readOpen } from '../io/ledger.ts'
import { reach, readEntries, readJson, readLines } from '../io/store.ts'
import { unlandedAgents } from '../io/unlanded-agents.ts'
import { isWeekHeld } from '../io/week-held.ts'
import { dueTexts, unlandedStep } from '../text/due.ts'
import { askPart } from './turn.ts'

const toldDue = { plugin: 'orchestra', key: 'toldDue' } as const

/**
 * Names what is due, each thing once until its own state changes, or gives `null`. What it notes in `toldDue` counts as
 * told only once the text went in: `noteTurnEnd` takes the note back otherwise. A file that cannot be read is named by the
 * health block and not here, since the line would then begin a turn after each turn.
 */
export async function dueLine(
  $: EngineInterface,
  scope: Scope,
  { work, folder, session }: Live,
): Promise<string | null> {
  const reports = reportsFolder(folder)
  const [plan, agents, { agents: running }, filed, { items: entries }, log, orders, isHeld, away] = await Promise.all([
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    findRunning($, work, folder),
    reach($, reports, $.fs.list(reports)),
    readOpen($, scope, work),
    readLines($, logFolder(folder), asLogLine),
    readOrders($, folder),
    isWeekHeld($, scope),
    readAway($, scope),
  ])
  const planned = plan.kind === 'found' ? plan.value : null
  // Git is asked only where an item could need its answer.
  const isAsked = session.stoppedAt === null && (planned?.items ?? []).length > 0
  const ask = { event: 'turn.complete', signal: scope.signal }
  const unlanded = isAsked ? await askPart($, ask, unlandedStep, () => unlandedAgents($, scope, work)) : null
  const files = filed.kind === 'found' ? filed.value.map(({ name }) => name) : []
  const helpers = agents.items.map(({ value }) => value)
  const { value: told = [] } = await $.state.get(toldDue)
  const named = nameDue(
    {
      session,
      isWeekHeld: isHeld,
      isAway: away !== null,
      plan: planned,
      helpers,
      running: running.map(({ name }) => name),
      filed: helpers
        .filter(({ name, rounds = 1 }) => files.includes(`${name}.${String(rounds)}.json`))
        .map(({ name }) => name),
      unlanded: unlanded?.items ?? null,
      entries,
      log: log.items,
      orders: orders.items.flatMap(({ name, text }) => {
        const facts = readFacts(text, name)
        return facts === null ? [] : [{ ...facts, name }]
      }),
    },
    told,
  )
  // One that could not be closed stays open and in `toldDue`, so the next end tries again.
  const close = named.closes.map((id) => ({ id, how: 'named', evidence: dueTexts.named }))
  if (close.length > 0) await enter($, scope, { close }, work)
  await $.state.set(toldDue, [...named.told])
  return named.line
}
