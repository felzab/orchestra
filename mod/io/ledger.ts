// The ledger of a work: what is still open in it. Its lines are written here alone, and only here is an id given.
import type { EngineInterface } from 'claude-code'
import { ledgerFolder, workFile, workFolder } from '../core/paths.ts'
import { asLedgerLine, asWork, nextEntryIds, openEntries, type LedgerEntry } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Gathered, JsonObject, Scope, Unreadable, Written } from '../core/types.ts'
import { look } from './holder.ts'
import { appendLine, readJson, readLines } from './store.ts'

/** What an entry is opened with. Its id and its time are the writer's. */
export type NewEntry = Omit<LedgerEntry, 'id' | 'at'>

/** What `openEntry` answers: the id it gave, or why it wrote nothing. */
export type Opened = { readonly kind: 'opened'; readonly id: string } | Exclude<Written, { readonly kind: 'written' }>

type Shut = { readonly kind: 'unreadable'; readonly file: Unreadable }

/**
 * The ledger of the work this conversation holds, found as `logLine` finds the log. `null` where the folder's file names
 * another conversation or none, and where the work has no record in this folder: nothing is written then. With `work`,
 * that work's, as of an agent whose own work the conversation has since left for another in the folder: the store still
 * writes nothing where another conversation has taken the folder.
 */
async function findLedger($: EngineInterface, scope: Scope, work?: string): Promise<string | Shut | null> {
  if (work === undefined) {
    const standing = await look($, scope)
    if (standing.kind === 'unknown') return { kind: 'unreadable', file: standing.file }
    return standing.kind === 'holds' ? findLedger($, scope, standing.held.work) : null
  }
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, workFile(folder), asWork)
  if (record.kind === 'unreadable') return record
  if (record.kind === 'missing' || record.value.workspace !== scope.place.workspace) return null
  return ledgerFolder(folder)
}

/** The opening under way. Two at once would read the same highest id, so each waits for the one before. */
let opening: Promise<unknown> = Promise.resolve()

/**
 * Opens an entry under the next id that no line of the work's ledger holds, whatever session or segment wrote it. A line
 * that cannot be read may hold the highest, so then nothing is written and the line is named. `work` is as `findLedger`
 * takes it.
 */
export function openEntry($: EngineInterface, scope: Scope, entry: NewEntry, work?: string): Promise<Opened | null> {
  const mine = opening.then(() => writeOpen($, scope, entry, work))
  opening = mine.catch(() => undefined)
  return mine
}

async function writeOpen($: EngineInterface, scope: Scope, entry: NewEntry, work?: string): Promise<Opened | null> {
  const folder = await findLedger($, scope, work)
  if (typeof folder !== 'string') return folder
  const { items, unreadable } = await readLines($, folder, asLedgerLine)
  const [shut] = unreadable
  if (shut !== undefined) return { kind: 'unreadable', file: shut }
  const [id = ''] = nextEntryIds(items, 1)
  // The writer's own fields come last, here and in a change, so that what a caller passes on, such as an entry as
  // `readOpen` gave it, sets no id, time or event.
  const written = await addLine($, scope, folder, { ...entry, id, at: await now($), event: 'open' })
  return written.kind === 'written' ? { kind: 'opened', id } : written
}

/**
 * Gives the fields of an entry that differ from now on. None can be emptied: an entry that waits no more is closed. An id
 * that is not of the form `L-<n>` rejects the promise, which is a fault where a hook calls it, so a caller passes on only
 * an id the ledger gave. `work` is as `findLedger` takes it.
 */
export async function changeEntry(
  $: EngineInterface,
  scope: Scope,
  id: string,
  fields: Partial<NewEntry>,
  work?: string,
): Promise<Written | null> {
  const folder = await findLedger($, scope, work)
  if (typeof folder !== 'string') return folder
  return addLine($, scope, folder, { ...fields, id, at: await now($), event: 'change' })
}

/**
 * Closes an entry. An id that is not of the form `L-<n>` rejects the promise, which is a fault where a hook calls it, so a
 * caller passes on only an id the ledger gave.
 */
export async function closeEntry(
  $: EngineInterface,
  scope: Scope,
  id: string,
  how: string,
  evidence: string,
  work?: string,
): Promise<Written | null> {
  const folder = await findLedger($, scope, work)
  if (typeof folder !== 'string') return folder
  return addLine($, scope, folder, { id, at: await now($), event: 'close', how, evidence })
}

/**
 * The entries of the work's ledger that are open, in the order they were opened, and the lines that cannot be read.
 * `work` is as `findLedger` takes it.
 */
export async function readOpen($: EngineInterface, scope: Scope, work?: string): Promise<Gathered<LedgerEntry>> {
  const folder = await findLedger($, scope, work)
  if (folder === null) return { items: [], unreadable: [] }
  if (typeof folder !== 'string') return { items: [], unreadable: [folder.file] }
  const { items, unreadable } = await readLines($, folder, asLedgerLine)
  return { items: openEntries(items), unreadable }
}

/**
 * Adds a line that fits the ledger's form. One that does not, as with an id such as `L7`, would keep every later opening
 * from being written, so it is thrown back to the caller that made it.
 */
async function addLine($: EngineInterface, scope: Scope, folder: string, line: JsonObject): Promise<Written> {
  const read = asLedgerLine(line)
  if (read.kind === 'misfit') throw new Error(read.reason)
  return appendLine($, scope, folder, line)
}

async function now($: EngineInterface): Promise<string> {
  return timeAt(await $.clock.now())
}
