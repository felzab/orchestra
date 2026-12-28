// The works of a folder, and all there are. No list of them is kept, so they are read anew.
import type { EngineInterface } from 'claude-code'
import { ownFolders } from '../core/files.ts'
import { findOpenSession } from '../core/holder.ts'
import type { NamedFolder } from '../core/names.ts'
import { planFile, workFile, workFolder } from '../core/paths.ts'
import type { Work } from '../core/records.ts'
import { asWork } from '../core/records.ts'
import type { Found, Gathered, Roots, Scope, Unreadable } from '../core/types.ts'
import { nameTexts } from '../text/names.ts'
import { isTemporary, reach, readJson } from './store.ts'
import { spellPath } from './workspace.ts'

/**
 * The works that wait in this folder. Of the events only the start of a session may call it, and only where
 * the folder has a file in `held/`, since it reads every work there is; `begin`, `status` and `doctor` call it too.
 * A folder that is a link to a place outside the data root is passed over and stands among `unreadable`. So does a copy
 * of a work's folder, and the data root itself where it cannot be listed.
 */
export async function findWorks($: EngineInterface, scope: Scope): Promise<Gathered<Work>> {
  return (await findBothWorks($, scope)).here
}

/**
 * Every work of the data root, those that have ended and those of other folders among them. A link that leads out of the
 * data root and each copy of a work stand among `unreadable` here too, so whoever deletes takes `items` alone.
 */
export async function findAllWorks($: EngineInterface, roots: Roots): Promise<Gathered<Work>> {
  return withoutCopies(roots, await readWorks($, roots))
}

/**
 * What `findWorks` and `findAllWorks` give, from one reading of the data root, for whoever needs the two. `planned` are the
 * works of this folder that an earlier orchestra built by a written plan and that have no end. Nothing goes on with them, so
 * they do not wait here: `begin` ends them. Such a one has a plan, or stands between two sessions.
 */
export async function findBothWorks(
  $: EngineInterface,
  { place: { roots, workspace } }: Scope,
): Promise<{ readonly here: Gathered<Work>; readonly all: Gathered<Work>; readonly planned: readonly Work[] }> {
  const read = await readWorks($, roots)
  const open = read.items.filter(({ value: work }) => work.workspace === workspace && work.end === null)
  const looked = await Promise.all(
    open.map(async (one) => ({ one, isPlanned: findOpenSession(one.value) === null || (await $.fs.exists(planFile(workFolder(roots, one.name)))) })),
  )
  const these = (isPlanned: boolean): Gathered<Work> =>
    withoutCopies(roots, { ...read, items: looked.filter((look) => look.isPlanned === isPlanned).map(({ one }) => one) })
  return { here: these(false), all: withoutCopies(roots, read), planned: these(true).items }
}

interface NamedWork {
  /** The name of its folder, which a copy's record does not bear. */
  readonly name: string
  readonly value: Work
}

function readWorks($: EngineInterface, roots: Roots): Promise<Gathered<NamedWork>> {
  const read = ({ name, astray }: Folder): Promise<Found<Work>> =>
    astray === null
      ? readJson($, workFile(workFolder(roots, name)), asWork)
      : Promise.resolve({ kind: 'unreadable', file: astray })
  return readFolders($, roots, () => true, read)
}

/** Every path of a work is made from its name, so a copy of its folder would be taken for the work itself. */
function withoutCopies(roots: Roots, { items, unreadable }: Gathered<NamedWork>): Gathered<Work> {
  const isCopy = ({ name, value }: NamedWork): boolean => value.name !== name
  const copies = items
    .filter(isCopy)
    .map(({ name, value }) => broken(workFile(workFolder(roots, name)), nameTexts.copy(value.name)))
  return {
    items: items.filter((one) => !isCopy(one)).map(({ value }) => value),
    unreadable: [...unreadable, ...copies],
  }
}

/** What cannot be read of a work. Of a folder that is a link the folder itself is named. */
export function findShut(scope: Scope, name: string, unreadable: readonly Unreadable[]): Unreadable | undefined {
  const folder = workFolder(scope.place.roots, name)
  return unreadable.find(({ path }) => path === folder || path === workFile(folder))
}

/**
 * The folders of the data root that bear this name in any case, and hold a work or another file. One among `unreadable`
 * could not be looked into, or the data root could not be listed, so whether the name is taken is not known.
 */
export function findNames($: EngineInterface, roots: Roots, name: string): Promise<Gathered<NamedFolder>> {
  const look = async ({ name: folder, astray }: Folder): Promise<Found<NamedFolder['value']>> => {
    const path = workFolder(roots, folder)
    // A link bears its name wherever it leads.
    if (astray !== null) return { kind: 'found', value: 'other' }
    const work = await reach($, path, $.fs.exists(workFile(path)))
    if (work.kind === 'unreadable') return work
    return work.kind === 'found' && work.value ? { kind: 'found', value: 'work' } : findFile($, path)
  }
  return readFolders($, roots, (one) => one.toLowerCase() === name, look)
}

interface Folder {
  readonly name: string
  /** Why it is no work's folder, where it is a link that does not stay in the data root. */
  readonly astray: Unreadable | null
}

const broken = (path: string, reason: string): Unreadable => ({ path, line: null, cause: 'broken', reason })

/**
 * What `look` finds in each folder of the data root that `isMeant` takes, but orchestra's own. They are looked at side by
 * side, so that several that do not come back cost the wait of one.
 */
async function readFolders<T>(
  $: EngineInterface,
  roots: Roots,
  isMeant: (name: string) => boolean,
  look: (folder: Folder) => Promise<Found<T>>,
): Promise<Gathered<{ readonly name: string; readonly value: T }>> {
  const listed = await reach($, roots.data, $.fs.list(roots.data))
  if (listed.kind === 'missing') return { items: [], unreadable: [] }
  if (listed.kind === 'unreadable') return { items: [], unreadable: [listed.file] }
  const entries = listed.value.filter(
    ({ name, kind, isLink }) => isMeant(name) && !ownFolders.includes(name) && (isLink || kind === 'dir'),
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

/** Why a folder of the data root is no work's, since it is a link that does not stay there, or `null`. */
export async function findAstray($: EngineInterface, roots: Roots, name: string): Promise<Unreadable | null> {
  return (await readLink($, roots, name))?.astray ?? null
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
    if (kind !== 'dir' && !isTemporary(name)) return { kind: 'found', value: 'other' }
    const below = kind === 'dir' ? await findFile($, `${folder}/${name}`) : null
    if (below !== null && below.kind !== 'missing') return below
  }
  return { kind: 'missing' }
}
