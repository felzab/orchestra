// The ledger of a work: what is still open in it. Its lines are written here alone, and only here is an id given.
import type { EngineInterface } from 'claude-code'
import { ledgerFolder, workFile, workFolder } from '../core/paths.ts'
import {
  asLedgerLine,
  asWork,
  type LedgerEntry,
  type LedgerLine,
  nextEntryIds,
  openEntries,
} from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Gathered, JsonObject, Scope, Unreadable, Written } from '../core/types.ts'
import { judgeTexts } from '../text/judge.ts'
import { workTexts } from '../text/work.ts'
import { look } from './holder.ts'
import { appendLines, readJson, readLines } from './store.ts'

/** What an entry is opened with. Its id and its time are the writer's. */
export type NewEntry = Omit<LedgerEntry, 'id' | 'at'>

/** The fields of an entry that differ from now on. `null` takes `askedAt`, `leaves`, `class`, `item` or `ruling` off. */
type Changed = Partial<Omit<NewEntry, 'askedAt' | 'leaves' | 'class' | 'item' | 'ruling'>> & {
  readonly class?: NewEntry['class'] | null
  readonly askedAt?: string | null
  readonly leaves?: string | null
  readonly item?: string | null
  readonly ruling?: number | null
}

/** What one call writes into the ledger. */
interface LedgerCall {
  readonly open?: readonly NewEntry[]
  readonly change?: readonly { readonly id: string; readonly fields: Changed }[]
  readonly close?: readonly { readonly id: string; readonly how: string; readonly evidence: string }[]
}

/** What `enter` answers: the ids it gave, one for each of `open` in its order, or why it wrote nothing. */
type Entered =
  { readonly kind: 'entered'; readonly ids: readonly string[] } | Exclude<Written, { readonly kind: 'written' }>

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

/** The call under way. Two openings at once would read the same highest id, so each call waits for the one before. */
let entering: Promise<unknown> = Promise.resolve()

/** Lets what reads the ledger and then writes it follow what came before. `run` is given the ledger's folder. */
function inRow<T>(
  $: EngineInterface,
  scope: Scope,
  work: string | undefined,
  run: (folder: string) => Promise<T>,
): Promise<T | Shut | null> {
  const mine = entering.then(async () => {
    const folder = await findLedger($, scope, work)
    return typeof folder === 'string' ? run(folder) : folder
  })
  entering = mine.catch(() => undefined)
  return mine
}

/**
 * Opens, changes and closes entries with one reading of the ledger and one write: every line of the call stands, or none.
 * Each opened entry gets the next id that no line holds, whatever session or segment wrote it. A line that cannot be read
 * may hold the highest, so then nothing is opened and the line is named. `work` is as `findLedger` takes it.
 *
 * A line that does not fit the ledger's form, as one with an id such as `L7`, rejects the promise and nothing is written,
 * since it would keep every later opening from being written. That is a fault where a hook calls it, so a caller passes
 * on only an id the ledger gave.
 */
export function enter($: EngineInterface, scope: Scope, lines: LedgerCall, work?: string): Promise<Entered | null> {
  return inRow($, scope, work, (folder) => write($, scope, folder, lines))
}

async function write(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  { open = [], change = [], close = [] }: LedgerCall,
): Promise<Entered> {
  // A new id alone needs what stands there, so an entry can be changed and closed beside a line nobody can read.
  const read = open.length === 0 ? null : await readLines($, folder, asLedgerLine)
  const [shut] = read?.unreadable ?? []
  if (shut !== undefined) return { kind: 'unreadable', file: shut }
  const ids = nextEntryIds(read?.items ?? [], open.length)
  const at = timeAt(await $.clock.now())
  // The writer's own fields come last, so that what a caller passes on, such as an entry as `readOpen` gave it, sets no
  // id, time or event.
  const lines: readonly JsonObject[] = [
    ...open.map((entry, index) => ({ ...entry, id: ids[index] ?? '', at, event: 'open' })),
    ...change.map(({ id, fields }) => ({ ...fields, id, at, event: 'change' })),
    ...close.map(({ id, how, evidence }) => ({ id, at, event: 'close', how, evidence })),
  ]
  for (const line of lines) {
    const fits = asLedgerLine(line)
    if (fits.kind === 'misfit') throw new Error(fits.reason)
  }
  const written = await appendLines($, scope, folder, lines)
  return written.kind === 'written' ? { kind: 'entered', ids } : written
}

export const asWritten = (entered: Entered | null): Written | null =>
  entered?.kind === 'entered' ? { kind: 'written' } : entered

/** Opens one entry, as `enter` does. */
export async function openEntry(
  $: EngineInterface,
  scope: Scope,
  entry: NewEntry,
  work?: string,
): Promise<Opened | null> {
  const entered = await enter($, scope, { open: [entry] }, work)
  return entered?.kind === 'entered' ? { kind: 'opened', id: entered.ids[0] ?? '' } : entered
}

/**
 * Gives the fields of an entry that differ from now on, as `enter` does. None but those `Changed` names can be
 * emptied: an entry that waits no more is closed.
 */
export async function changeEntry(
  $: EngineInterface,
  scope: Scope,
  id: string,
  fields: Changed,
  work?: string,
): Promise<Written | null> {
  return asWritten(await enter($, scope, { change: [{ id, fields }] }, work))
}

/** Closes one entry, as `enter` does. */
export async function closeEntry(
  $: EngineInterface,
  scope: Scope,
  id: string,
  how: string,
  evidence: string,
  work?: string,
): Promise<Written | null> {
  return asWritten(await enter($, scope, { close: [{ id, how, evidence }] }, work))
}

/** How a finding ends whose item has landed. */
const fixed = 'fixed'

/**
 * Closes, as `fixed` with the commit as evidence, each open finding that got this item before the work that landed began.
 * `begunAt` is when the landed agent's last round began, by the log's line `messaged` or the agent's record, or the time
 * of the coordinator's own commit. Where the landed order `named` findings, those alone are closed, since another fix mends
 * the rest. A line that cannot be read keeps no other finding from being closed.
 */
export async function closeFixed(
  $: EngineInterface,
  scope: Scope,
  item: string,
  commit: string,
  begunAt: string,
  named: readonly string[] = [],
): Promise<Written | null> {
  const entered = await inRow($, scope, undefined, async (folder) => {
    const { items } = await readLines($, folder, asLedgerLine)
    const given = givenItems(items)
    const isFixed = (entry: LedgerEntry): boolean =>
      entry.kind === 'finding' &&
      entry.item === item &&
      (named.length === 0 || named.includes(entry.id)) &&
      Date.parse(given.get(entry.id)?.at ?? entry.at) < Date.parse(begunAt)
    const close = openEntries(items)
      .filter(isFixed)
      .map(({ id }) => ({ id, how: fixed, evidence: commit }))
    return write($, scope, folder, { close })
  })
  return asWritten(entered)
}

/** When each entry got the item it holds, by its id. A line that names the item it holds already gives nothing anew. */
export function givenItems(
  lines: readonly LedgerLine[],
): ReadonlyMap<string, { readonly item: string; readonly at: string }> {
  const given = new Map<string, { item: string; at: string }>()
  for (const line of lines) {
    if (line.event === 'close' || line.item === undefined || given.get(line.id)?.item === line.item) continue
    if (line.item === null) given.delete(line.id)
    else given.set(line.id, { item: line.item, at: line.at })
  }
  return given
}

/** The commits a close names as its evidence, each by its whole name or its first digits, of which git shows seven. */
export const commitsIn = (evidence: string): readonly string[] => evidence.match(/\b[0-9a-f]{7,64}\b/g) ?? []

/**
 * Whether an entry was ever opened again, by whichever of the two that do so. What it became has a close of its own, by
 * which that one is found, so no entry opens again twice.
 */
export const isOpenedAgain = (lines: readonly LedgerLine[], id: string): boolean =>
  lines.some((line) => line.event === 'open' && saysAgain(line.text, id))

const saysAgain = (text: string, id: string): boolean =>
  [workTexts.openAgain(id), judgeTexts.openAgain(id)].some((words) => text.startsWith(words))

/** The entry's id behind those of the entries it was before, each closed and opened again as the next. */
export function chainOf(lines: readonly LedgerLine[], id: string): readonly string[] {
  const opened = lines.filter((line) => line.event === 'open')
  const text = opened.find((line) => line.id === id)?.text ?? ''
  const before = opened.find((line) => saysAgain(text, line.id))
  return before === undefined ? [id] : [...chainOf(lines, before.id), id]
}

/**
 * Opens again, under a new id and with a text that names the old one, each finding a close with this commit ended, and
 * none that was opened again already. `work` is as `findLedger` takes it.
 */
export async function reopenFixed(
  $: EngineInterface,
  scope: Scope,
  commit: string,
  work?: string,
): Promise<Written | null> {
  const entered = await inRow($, scope, work, async (folder) => {
    const { items } = await readLines($, folder, asLedgerLine)
    const open = items.flatMap((line, index) => {
      if (line.event !== 'close' || line.how !== fixed) return []
      if (!commitsIn(line.evidence).some((named) => commit.startsWith(named))) return []
      const ended = openEntries(items.slice(0, index)).find(({ id }) => id === line.id)
      if (ended?.kind !== 'finding' || isOpenedAgain(items, ended.id)) return []
      return [{ ...ended, text: `${workTexts.openAgain(ended.id)}${ended.text}` }]
    })
    return write($, scope, folder, { open })
  })
  return asWritten(entered)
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
