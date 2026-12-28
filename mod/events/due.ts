// What is due once a turn of the main conversation has ended.
import type { EngineInterface } from 'claude-code'
import { type DueFacts, nameDue } from '../core/due.ts'
import { agentsFolder, ledgerFolder, logFolder } from '../core/paths.ts'
import { asHelper, asLedgerLine, asLogLine, openEntries } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { findRunning } from '../io/agents.ts'
import { readAway } from '../io/away.ts'
import type { Live } from '../io/holder.ts'
import { readEntries, readLines } from '../io/store.ts'
import { isWeekHeld } from '../io/week-held.ts'

const toldDue = { plugin: 'orchestra', key: 'toldDue' } as const

/**
 * Names what is due in one text, each thing once until its own state changes, or gives `null`. What it notes in `toldDue`
 * counts as told only once the text went in: `noteTurnEnd` takes the note back otherwise. A file that cannot be read is named
 * by the health block and not here, since the line would then begin a turn after each turn.
 */
export async function dueLine($: EngineInterface, scope: Scope, live: Live): Promise<string | null> {
  const [facts, isHeld] = await Promise.all([readDue($, scope, live), isWeekHeld($, scope)])
  const { value: told = [] } = await $.state.get(toldDue)
  const named = nameDue({ ...facts, isWeekHeld: isHeld }, told)
  await $.state.set(toldDue, [...named.told])
  return named.line
}

/** Reads what decides what is due, but whether the week holds, which `mod/io/week-held.ts` says. */
export async function readDue($: EngineInterface, scope: Scope, { work, folder, session }: Live): Promise<Omit<DueFacts, 'isWeekHeld'>> {
  const [agents, running, ledger, log, away] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    findRunning($, work, folder),
    readLines($, ledgerFolder(folder), asLedgerLine),
    readLines($, logFolder(folder), asLogLine),
    readAway($, scope),
  ])
  return {
    session,
    isAway: away !== null,
    helpers: agents.items.map(({ value }) => value),
    running: running.agents.map(({ name }) => name),
    entries: openEntries(ledger.items),
    log: log.unreadable.some(({ line }) => line === null) ? null : log.items,
  }
}
