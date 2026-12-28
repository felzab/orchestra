// What decides what is due once a turn of the main conversation has ended.
import type { EngineInterface } from 'claude-code'
import type { DueFacts } from '../core/due.ts'
import { agentsFolder, ledgerFolder, logFolder } from '../core/paths.ts'
import { asHelper, asLedgerLine, asLogLine, openEntries } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { findRunning } from './agents.ts'
import type { Live } from './at-hand.ts'
import { readAway } from './away.ts'
import { readEntries, readLines } from './store.ts'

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
