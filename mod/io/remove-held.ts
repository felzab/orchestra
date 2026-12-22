// The file in `held/` that names a work which is removed.
import type { EngineInterface } from 'claude-code'
import { heldFolder } from '../core/paths.ts'
import { asHeld } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { readEntries, removeFile } from './store.ts'
import { endUnwritten, nameFile } from './work.ts'

/**
 * Deletes the one that names this work. Where it cannot go, nothing else may be deleted, and it gives the reason, or
 * `null`. What a file says decides, since the folder it is named after may work on another one by now.
 */
export async function takeHeld($: EngineInterface, scope: Scope, work: string): Promise<string | null> {
  const folder = heldFolder(scope.place.roots)
  const { items, unreadable } = await readEntries($, folder, asHeld)
  // One that cannot be opened may name this work. A damaged one bars nobody, whatever it names.
  const shut = unreadable.find(({ cause }) => cause !== 'broken')
  if (shut !== undefined) return nameFile(shut)
  for (const { id } of items.filter(({ value }) => value.work === work)) {
    const fault = endUnwritten(await removeFile($, scope, `${folder}/${id}.json`))
    if (fault !== null) return fault.text
  }
  return null
}
