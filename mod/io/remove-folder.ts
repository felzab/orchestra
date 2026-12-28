// The removal of a folder with all that lies in it. Claude Code removes one name at a time and no folder that holds anything.
import type { EngineInterface } from 'claude-code'
import { takeInGroups } from '../core/groups.ts'
import type { Found, Unreadable } from '../core/types.ts'
import { codeOf, reach } from './store.ts'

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
  // Of the path given no listing tells whether it is a link. Its removal does: it takes a link away, and a folder that
  // holds something, which stays, is then listed.
  const removed = await removeAlone($, path)
  if (removed.kind === 'unreadable') return [removed.file]
  return removed.kind === 'found' && removed.value === 'full' ? emptyAndRemove($, path) : []
}

/** Deletes a file, a link or an empty folder, and finds `full` for a folder that holds something, which stays. */
export function removeAlone($: EngineInterface, path: string): Promise<Found<'gone' | 'full'>> {
  const removal = $.fs.remove(path).then(
    () => 'gone' as const,
    (error: unknown) => {
      if (codeOf(error) === 'ENOTEMPTY') return 'full' as const
      throw error
    },
  )
  return reach($, path, removal)
}

/**
 * Lists the folders level by level, deletes what lies in them, and then the folders from the deepest up. Each step goes in
 * groups of its own, since groups within groups would make more calls at once with each level.
 */
async function emptyAndRemove($: EngineInterface, top: string): Promise<readonly Unreadable[]> {
  const stayed: Unreadable[] = []
  /** The folders that still hold something, which are not tried. */
  const full = new Set<string>()
  const above = (path: string): string => path.slice(0, path.lastIndexOf('/'))
  const remove = async (paths: readonly string[]): Promise<void> => {
    for (const file of (await takeInGroups(paths, (path) => removeOne($, path))).flat()) {
      stayed.push(file)
      full.add(above(file.path))
    }
  }

  const levels: (readonly string[])[] = []
  const others: string[] = []
  for (let level: readonly string[] = [top]; level.length > 0;) {
    levels.push(level)
    const below: string[] = []
    for (const [index, listed] of (await takeInGroups(level, (path) => reach($, path, $.fs.list(path)))).entries()) {
      const folder = level[index] ?? ''
      if (listed.kind === 'unreadable') {
        stayed.push(listed.file)
        full.add(folder)
      }
      if (listed.kind !== 'found') continue
      for (const { name, kind, isLink } of listed.value) {
        const kin = kind === 'dir' && !isLink ? below : others
        kin.push(`${folder}/${name}`)
      }
    }
    level = below
  }
  await remove(others)
  for (const level of levels.toReversed()) {
    for (const folder of level) if (full.has(folder)) full.add(above(folder))
    await remove(level.filter((folder) => !full.has(folder)))
  }
  return stayed
}

async function removeOne($: EngineInterface, path: string): Promise<readonly Unreadable[]> {
  const removed = await reach($, path, $.fs.remove(path))
  return removed.kind === 'unreadable' ? [removed.file] : []
}
