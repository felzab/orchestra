// The works of a folder. No list of them is kept, so they are read anew.
import type { EngineInterface } from 'claude-code'
import { ownFolders } from '../core/files.ts'
import type { Taken } from '../core/names.ts'
import { workFile, workFolder } from '../core/paths.ts'
import type { Work } from '../core/records.ts'
import { asWork } from '../core/records.ts'
import type { Found, Gathered, Roots, Scope, Unreadable } from '../core/types.ts'
import { nameTexts } from '../text/names.ts'
import { reach, readJson } from './store.ts'
import { spellPath } from './workspace.ts'

/**
 * The works without an end that name this folder, and those that were copied away from it, whose `workspace` is another.
 * Of the events only the start of a session may call it, since it reads every work there is; `begin`, `status` and
 * `doctor` call it too. A folder that is a link to a place outside the data root is passed over and stands among
 * `unreadable`. So does a copy of a work's folder, and the data root itself where it cannot be listed.
 */
export async function findWorks($: EngineInterface, scope: Scope): Promise<Gathered<Work>> {
  const { roots, workspace } = scope.place
  const read = async ({ name, astray }: Folder): Promise<Found<Work>> => {
    if (astray !== null) return { kind: 'unreadable', file: astray }
    const path = workFile(workFolder(roots, name))
    const found = await readJson($, path, asWork)
    if (found.kind !== 'found') return found
    const work = found.value
    const isHere = work.workspace === workspace || work.copiedFrom === workspace
    if (!isHere || work.end !== null) return { kind: 'missing' }
    // Every path of a work is made from its name, so a copy of its folder would be taken for the work itself.
    return work.name === name ? found : { kind: 'unreadable', file: broken(path, nameTexts.copy(work.name)) }
  }
  const { items, unreadable } = await readFolders($, roots, read)
  return { items: items.map(({ value }) => value), unreadable }
}

/** The names a new work cannot have in the data root: those of the works, and those of other folders with files. */
interface Names extends Omit<Taken, 'branches'> {
  /** What could not be looked into, the data root among it. Whether a name there is taken is not known. */
  readonly unreadable: readonly Unreadable[]
}

export async function findNames($: EngineInterface, roots: Roots): Promise<Names> {
  const look = async ({ name, astray }: Folder): Promise<Found<'work' | 'other'>> => {
    const path = workFolder(roots, name)
    // A link bears its name wherever it leads.
    if (astray !== null) return { kind: 'found', value: 'other' }
    const work = await reach($, path, $.fs.exists(workFile(path)))
    if (work.kind === 'unreadable') return work
    return work.kind === 'found' && work.value ? { kind: 'found', value: 'work' } : findFile($, path)
  }
  const { items, unreadable } = await readFolders($, roots, look)
  const named = (sort: 'work' | 'other'): readonly string[] =>
    items.filter(({ value }) => value === sort).map(({ name }) => name)
  return { works: named('work'), others: named('other'), unreadable }
}

interface Folder {
  readonly name: string
  /** Why it is no work's folder, where it is a link that does not stay in the data root. */
  readonly astray: Unreadable | null
}

const broken = (path: string, reason: string): Unreadable => ({ path, line: null, cause: 'broken', reason })

/**
 * What `look` finds in each folder of the data root but orchestra's own. They are looked at side by side, so that several
 * that do not come back cost the wait of one.
 */
async function readFolders<T>(
  $: EngineInterface,
  roots: Roots,
  look: (folder: Folder) => Promise<Found<T>>,
): Promise<Gathered<{ readonly name: string; readonly value: T }>> {
  const listed = await reach($, roots.data, $.fs.list(roots.data))
  if (listed.kind === 'missing') return { items: [], unreadable: [] }
  if (listed.kind === 'unreadable') return { items: [], unreadable: [listed.file] }
  const entries = listed.value.filter(
    ({ name, kind, isLink }) => !ownFolders.includes(name) && (isLink || kind === 'dir'),
  )
  const read = async ({ name, isLink }: (typeof entries)[number]): Promise<{ name: string; found: Found<T> }> => {
    const folder = isLink ? await readLink($, roots, name) : { name, astray: null }
    return { name, found: folder === null ? { kind: 'missing' } : await look(folder) }
  }
  const all = await Promise.all(entries.map(read))
  return {
    items: all.flatMap(({ name, found }) => (found.kind === 'found' ? [{ name, value: found.value }] : [])),
    unreadable: all.flatMap(({ found }) => (found.kind === 'unreadable' ? [found.file] : [])),
  }
}

/** A link in the data root as a folder there, or `null` where it leads to a file. */
async function readLink($: EngineInterface, roots: Roots, name: string): Promise<Folder | null> {
  const path = workFolder(roots, name)
  const target = await reach($, path, findTarget($, path))
  if (target.kind === 'missing') return { name, astray: broken(path, nameTexts.linkNowhere) }
  if (target.kind === 'unreadable') {
    const { file } = target
    return { name, astray: file.cause === 'slow' ? file : broken(path, nameTexts.linkLost(file.reason)) }
  }
  const { isFile, landed } = target.value
  if (isFile) return null
  if (landed === null) return { name, astray: broken(path, nameTexts.linkNowhere) }
  const isInside = landed.startsWith(`${await spellPath($, roots.data)}/`)
  return { name, astray: isInside ? null : broken(path, nameTexts.linkOutside(landed)) }
}

/** Where a link leads, in the spelling of a folder's path, or `null` for nowhere. */
async function findTarget($: EngineInterface, path: string): Promise<{ isFile: boolean; landed: string | null }> {
  const { kind, realPath } = await $.fs.stat(path, { resolve: true })
  const isFile = kind === 'file'
  return { isFile, landed: isFile || realPath === undefined ? null : await spellPath($, path) }
}

/** Finds a file anywhere below, but for what a write that was cut short leaves. `missing` says that there is none. */
async function findFile($: EngineInterface, folder: string): Promise<Found<'other'>> {
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind !== 'found') return listed
  for (const { name, kind } of listed.value) {
    const isCutShort = /\.tmp-[0-9a-f]{8}$/.test(name)
    if (kind !== 'dir' && !isCutShort) return { kind: 'found', value: 'other' }
    const below = kind === 'dir' ? await findFile($, `${folder}/${name}`) : null
    if (below !== null && below.kind !== 'missing') return below
  }
  return { kind: 'missing' }
}
