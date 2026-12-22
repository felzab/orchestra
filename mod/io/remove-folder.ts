// The removal of a folder with all that lies in it. Claude Code removes one name at a time and no folder that holds anything.
import type { EngineInterface } from 'claude-code'
import type { Unreadable } from '../core/types.ts'
import { reach } from './store.ts'

/**
 * Deletes the folder, the deepest first, and gives each path that stayed with the reason; one that is gone already is no
 * fault. What stands above such a path stays with it and is not named beside it. That the folder may go is decided by
 * whoever calls this.
 *
 * A link is taken away itself and nothing behind it is touched, on Windows a junction too. `isLink` of the listing tells
 * one and never `$.fs.stat`, which calls a junction a folder: a walk that went by it emptied the target (docs/platform.md,
 * D81).
 */
export async function removeFolder($: EngineInterface, path: string): Promise<readonly Unreadable[]> {
  // Of the path given no listing tells whether it is a link. Its removal does: it takes a link away, and fails for a
  // folder that holds something, which alone is then listed.
  const removal = $.fs.remove(path).then(
    () => 'gone' as const,
    (error: unknown) => {
      if (/ failed: ENOTEMPTY/.test(String(error))) return 'full' as const
      throw error
    },
  )
  const removed = await reach($, path, removal)
  if (removed.kind === 'unreadable') return [removed.file]
  return removed.kind === 'found' && removed.value === 'full' ? emptyAndRemove($, path) : []
}

async function emptyAndRemove($: EngineInterface, folder: string): Promise<readonly Unreadable[]> {
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind === 'missing') return []
  if (listed.kind === 'unreadable') return [listed.file]
  const stayed: Unreadable[] = []
  for (const { name, kind, isLink } of listed.value) {
    const path = `${folder}/${name}`
    stayed.push(...(await (kind === 'dir' && !isLink ? emptyAndRemove($, path) : removeOne($, path))))
  }
  return stayed.length === 0 ? removeOne($, folder) : stayed
}

async function removeOne($: EngineInterface, path: string): Promise<readonly Unreadable[]> {
  const removed = await reach($, path, $.fs.remove(path))
  return removed.kind === 'unreadable' ? [removed.file] : []
}
