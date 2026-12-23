// What ended works left open for their project, each entry as one file: where the files stand, and how one comes and goes.
import type { EngineInterface } from 'claude-code'
import { keyOf, waitingFolder, workFile, workFolder } from '../core/paths.ts'
import { asWaitingEntry, asWork, type LedgerEntry, type WaitingEntry } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Found, Place, Scope, Written } from '../core/types.ts'
import { closeEntry } from './ledger.ts'
import { mainCheckoutOf } from './own-places.ts'
import { changeJson, readJson, removeFile } from './store.ts'

/**
 * The folder of the waiting list. A linked worktree and its main checkout have one list, so that what a work left in a
 * worktree is still found once that worktree is gone. Where git refuses to read the folder, it throws, since
 * under another key an entry would be lost. On a computer without git nothing tells a linked worktree, which then has a
 * list of its own.
 */
export async function waitingPlace($: EngineInterface, place: Place): Promise<string> {
  return waitingFolder(place.roots, await keyOf(await mainCheckoutOf($, place.workspace)))
}

/** An entry's name in the list, which is its file's without the ending: ids are counted for each work anew. */
export const leftName = (work: string, id: string): string => `${work}-${id}`

/**
 * Puts entries of an ended work on the list, each apart from the others. One that stands there takes the entry's fields of
 * now, so a second call adds what is missing and what was noted since. Gives each entry with what became of its file.
 */
export async function leaveOpen(
  $: EngineInterface,
  scope: Scope,
  work: string,
  entries: readonly LedgerEntry[],
): Promise<readonly { readonly name: string; readonly written: Written }[]> {
  const folder = await waitingPlace($, scope.place)
  const movedAt = timeAt(await $.clock.now())
  const left: { name: string; written: Written }[] = []
  for (const entry of entries) {
    const name = leftName(work, entry.id)
    const written = await changeJson($, scope, `${folder}/${name}.json`, asWaitingEntry, (old) =>
      old === null ? { ...entry, work, movedAt } : entry,
    )
    left.push({ name, written })
  }
  return left
}

/** One entry of the list by its name. */
export async function readLeft($: EngineInterface, scope: Scope, name: string): Promise<Found<WaitingEntry>> {
  return readJson($, `${await waitingPlace($, scope.place)}/${name}.json`, asWaitingEntry)
}

/**
 * Closes an entry of the list in the ledger of its work, and then takes its file away: cut off between the two, it stands
 * in the list still and is closed once more. A work whose record is gone has no ledger to write into.
 */
export async function closeLeft(
  $: EngineInterface,
  scope: Scope,
  { work, id }: Pick<WaitingEntry, 'work' | 'id'>,
  how: string,
  evidence: string,
): Promise<Written> {
  const record = await readJson($, workFile(workFolder(scope.place.roots, work)), asWork)
  if (record.kind === 'unreadable') return record
  if (record.kind === 'found') {
    // No session of an ended work is open, so whoever has the folder now bars nothing. It may have run in another
    // checkout of the project, and the ledger is written for its own folder alone.
    const place = { ...scope.place, workspace: record.value.workspace }
    const own: Scope = { ...scope, place, whatBars: () => Promise.resolve(null) }
    const closed = await closeEntry($, own, id, how, evidence, work)
    if (closed !== null && closed.kind !== 'written') return closed
  }
  return removeFile($, scope, `${await waitingPlace($, scope.place)}/${leftName(work, id)}.json`)
}
