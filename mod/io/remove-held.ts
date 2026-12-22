// The files in `held/` that name a work which is removed.
import type { EngineInterface } from 'claude-code'
import { heldFolder } from '../core/paths.ts'
import { asHeld } from '../core/records.ts'
import type { Phase, Scope } from '../core/types.ts'
import { heldTexts } from '../text/remove-held.ts'
import { readEntries, removeFile } from './store.ts'
import { endUnwritten, nameFile } from './work.ts'

/**
 * Deletes the one that names this work, or all of them for `null`. Where one cannot go, nothing else may be deleted. What
 * a file says decides, since the folder it is named after may work on another one by now.
 */
export async function takeHeld($: EngineInterface, scope: Scope, work: string | null): Promise<Phase> {
  const folder = heldFolder(scope.place.roots)
  const { items, unreadable } = await readEntries($, folder, asHeld)
  // One that cannot be opened may name this work. A damaged one bars nobody, whatever it names.
  const shut = unreadable.find(({ cause }) => cause !== 'broken')
  if (shut !== undefined) return { kind: 'stops', text: nameFile(shut) }
  const named = items
    .filter(({ value }) => work === null || value.work === work)
    .map(({ id }) => `${folder}/${id}.json`)
  for (const path of [...named, ...(work === null ? unreadable.map((file) => file.path) : [])]) {
    const fault = endUnwritten(await removeFile($, scope, path))
    if (fault !== null) return { kind: 'stops', text: fault.text }
  }
  const damaged = work === null ? [] : unreadable
  return { kind: 'goes', said: damaged.map(({ path, reason }) => heldTexts.damaged(path, reason)) }
}
