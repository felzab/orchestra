// The works of a folder. No list of them is kept, so they are read anew.
import type { EngineInterface } from 'claude-code'
import { ownFolders } from '../core/files.ts'
import type { Taken } from '../core/names.ts'
import { workFile, workFolder } from '../core/paths.ts'
import type { Work } from '../core/records.ts'
import { asWork } from '../core/records.ts'
import type { Found, Gathered, Roots, Scope } from '../core/types.ts'
import { nameTexts } from '../text/names.ts'
import { readJson } from './store.ts'
import { spellPath } from './workspace.ts'

/**
 * The works without an end that name this folder, and those that were copied away from it, whose `workspace` is another.
 * Only the start of a session and `begin` may call it, since it reads every work there is. A folder that is a link to a
 * place outside the data root is passed over and stands among `unreadable`, and so does a copy of a work's folder.
 */
export async function findWorks($: EngineInterface, scope: Scope): Promise<Gathered<Work>> {
  const { roots, workspace } = scope.place
  const read = async ({ name, astray }: Folder): Promise<Found<Work>> => {
    const path = workFolder(roots, name)
    const broken = (of: string, reason: string) =>
      ({ kind: 'unreadable', file: { path: of, line: null, cause: 'broken', reason } }) as const
    if (astray !== null) return broken(path, astray)
    const found = await readJson($, workFile(path), asWork)
    if (found.kind !== 'found') return found
    const work = found.value
    const isHere = work.workspace === workspace || work.copiedFrom === workspace
    if (!isHere || work.end !== null) return { kind: 'missing' }
    // Every path of a work is made from its name, so a copy of its folder would be taken for the work itself.
    return work.name === name ? found : broken(workFile(path), nameTexts.copy(work.name))
  }
  // Side by side, so that several files that do not come back cost the wait of one.
  const all = await Promise.all((await listFolders($, roots)).map(read))
  return {
    items: all.flatMap((found) => (found.kind === 'found' ? [found.value] : [])),
    unreadable: all.flatMap((found) => (found.kind === 'unreadable' ? [found.file] : [])),
  }
}

/** The names a new work cannot have in the data root: those of the works, and those of other folders with files. */
export async function findNames($: EngineInterface, roots: Roots): Promise<Omit<Taken, 'branches'>> {
  const works: string[] = []
  const others: string[] = []
  for (const { name, astray } of await listFolders($, roots)) {
    const path = workFolder(roots, name)
    if (astray === null && (await $.fs.exists(workFile(path)))) works.push(name)
    else if (astray !== null || (await holdsFile($, path))) others.push(name)
  }
  return { works, others }
}

interface Folder {
  readonly name: string
  /** Why it is no work's folder, where it is a link that does not stay in the data root. */
  readonly astray: string | null
}

/** The folders of the data root but orchestra's own. */
async function listFolders($: EngineInterface, roots: Roots): Promise<readonly Folder[]> {
  if (!(await $.fs.exists(roots.data))) return []
  const folders: Folder[] = []
  for (const { name, kind, isLink } of await $.fs.list(roots.data)) {
    if (ownFolders.includes(name)) continue
    if (kind === 'dir') folders.push({ name, astray: null })
    if (!isLink) continue
    try {
      const path = workFolder(roots, name)
      const { kind: target, realPath } = await $.fs.stat(path, { resolve: true })
      if (target === 'file') continue
      const landed = realPath === undefined ? null : await spellPath($, path)
      const isInside = landed?.startsWith(`${await spellPath($, roots.data)}/`) === true
      const outside = landed === null ? nameTexts.linkNowhere : nameTexts.linkOutside(landed)
      folders.push({ name, astray: isInside ? null : outside })
    } catch (error) {
      folders.push({ name, astray: nameTexts.linkLost(error instanceof Error ? error.message : String(error)) })
    }
  }
  return folders
}

/** Whether a file stands anywhere below, but for what a write that was cut short leaves. */
async function holdsFile($: EngineInterface, folder: string): Promise<boolean> {
  for (const { name, kind } of await $.fs.list(folder)) {
    if (kind === 'dir' ? await holdsFile($, `${folder}/${name}`) : !/\.tmp-[0-9a-f]{8}$/.test(name)) return true
  }
  return false
}
