// What lies in the folder of a work, each part read once for one answer, and only where somebody asks for it.
import type { EngineInterface } from 'claude-code'
import { once } from '../core/once.ts'
import { agentsFolder, askedFolder, ledgerFolder, logFolder, reportsFolder } from '../core/paths.ts'
import { asAsked, asHelper, asLedgerLine, asLogLine, asReport, type Asked, type Helper, type LedgerLine, type LogLine, type Report } from '../core/records.ts'
import type { Gathered } from '../core/types.ts'
import { type Entry, readEntries, readLines } from './store.ts'

export interface WorkFiles {
  readonly folder: string
  readonly agents: () => Promise<Gathered<Entry<Helper>>>
  readonly reports: () => Promise<Gathered<Entry<Report>>>
  readonly log: () => Promise<Gathered<LogLine>>
  readonly ledger: () => Promise<Gathered<LedgerLine>>
  readonly asked: () => Promise<Gathered<Entry<Asked>>>
}

export function workFiles($: EngineInterface, folder: string): WorkFiles {
  return {
    folder,
    agents: once(() => readEntries($, agentsFolder(folder), asHelper)),
    reports: once(() => readEntries($, reportsFolder(folder), asReport)),
    log: once(() => readLines($, logFolder(folder), asLogLine)),
    ledger: once(() => readLines($, ledgerFolder(folder), asLedgerLine)),
    asked: once(() => readEntries($, askedFolder(folder), asAsked)),
  }
}
