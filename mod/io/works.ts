// The works of a folder. No list of them is kept, so they are read anew.
import type { EngineInterface } from 'claude-code'
import { ownFolders } from '../core/files.ts'
import type { Taken } from '../core/names.ts'
import { workFile, workFolder } from '../core/paths.ts'
import type { Work } from '../core/records.ts'
import { asWork } from '../core/records.ts'
import type { Gathered, Roots, Scope, Unreadable } from '../core/types.ts'
import { nameTexts } from '../text/names.ts'
import { readJson } from './store.ts'
import { spellPath } from './workspace.ts'

/**
 * The works without an end that name this folder, and those that were copied away from it, whose `workspace` is another.
 * Only the start of a session and `begin` may call it, since it reads every work there is. A folder that is a link to a
 * place outside the data root is passed over and stands among `unreadable`.
 */
export async function findWorks($: EngineInterface, scope: Scope): Promise<Gathered<Work>> {
  const { roots, workspace } = scope.place
  const items: Work[] = []
  const unreadable: Unreadable[] = []
  // Side by side, so that several files that do not come back cost the wait of one.
  const read = async ({ name, astray }: Folder) => {
    const path = workFolder(roots, name)
    if (astray !== null)
      return { kind: 'unreadable', file: { path, line: null, cause: 'broken', reason: astray } } as const
    return readJson($, workFile(path), asWork)
  }
  for (const found of await Promise.all((await listFolders($, roots)).map(read))) {
    if (found.kind === 'unreadable') unreadable.push(found.file)
    if (found.kind !== 'found' || found.value.end !== null) continue
    if (found.value.workspace === workspace || found.value.copiedFrom === workspace) items.push(found.value)
  }
  return { items, unreadable }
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
      const target = await spellPath($, workFolder(roots, name))
      if ((await $.fs.stat(target)).kind === 'file') continue
      const isInside = target.startsWith(`${await spellPath($, roots.data)}/`)
      folders.push({ name, astray: isInside ? null : nameTexts.linkOutside(target) })
    } catch (error) {
      folders.push({ name, astray: nameTexts.linkLost(String(error)) })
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
