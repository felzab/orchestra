// The look at a project's folder: what `begin` says of it. It changes nothing there.
import type { EngineInterface } from 'claude-code'
import { type FolderLook, tooLargeFrom } from '../core/folder.ts'
import type { Scope } from '../core/types.ts'
import { wayOut } from '../core/way-out.ts'
import { git } from './git.ts'
import { historyOf } from './history.ts'
import { refusedPlaceOf } from './refused-places.ts'
import { reach } from './store.ts'
import { homeOf, isAnswered, syncedOf } from './synced.ts'
import { below, spellPath } from './workspace.ts'

type Notes = FolderLook['notes']

/**
 * The walk stops once the files it met hold `tooLargeFrom` bytes together, or once it has taken so many milliseconds:
 * `begin` has 40 seconds, and a walk through some hundred thousand small files takes most of them.
 */
const mostTime = 15_000
/** How many folders the walk lists side by side. */
const atOnce = 128

interface Walk extends Pick<FolderLook, 'notes' | 'size'> {
  /** The same as `size` where it stopped before the end, and otherwise `null`. */
  readonly cutAt: number | null
}

/**
 * Whether the folder has git, and one note for each thing that stands in the way. Where one of the looks breaks `onFault`
 * takes the error, and the notes of the others stand. `refusal` holds git's own words where it cannot read the folder.
 */
export async function lookAtFolder(
  $: EngineInterface,
  scope: Scope,
  onFault: (error: unknown) => void,
): Promise<FolderLook & Pick<Walk, 'cutAt'> & { readonly refusal: string | null }> {
  const { workspace } = scope.place
  const take = <T>(look: Promise<T>, instead: T): Promise<T> =>
    look.catch((error: unknown) => {
      onFault(error)
      return instead
    })
  const history = await historyOf($, workspace)
  // Before the walk, which in a home folder would cost most of the time `begin` has, and git is never set up there.
  const refused = await take(noteRefused($, workspace), [])
  const isWalked = history.git === 'no' && refused.length === 0
  const [synced, uncommitted, walk] = await Promise.all([
    take(noteSynced($, scope), []),
    history.git === 'yes' ? take(noteUncommitted($, workspace), []) : [],
    isWalked ? take(noteInner($, scope), unwalked) : unwalked,
  ])
  const outer = history.git === 'no' ? history.outer : null
  const ignored: Notes = outer === null ? [] : [{ kind: 'ignoredByOuter', outer }]
  return {
    git: history.git,
    hasRepository: history.git === 'no' && history.hasRepository,
    notes: [...ignored, ...refused, ...synced, ...uncommitted, ...walk.notes],
    size: walk.size,
    cutAt: walk.cutAt,
    refusal: history.git === 'unreadable' ? history.refusal : null,
  }
}

const unwalked: Walk = { notes: [], size: null, cutAt: null }

async function noteSynced($: EngineInterface, scope: Scope): Promise<Notes> {
  const { workspace } = scope.place
  const synced = await syncedOf($, workspace)
  if (synced === null || (!synced.isCertain && (await isAnswered($, scope)))) return []
  const projects = `${await homeOf($)}/Projects`
  const listed = await reach($, projects, $.fs.list(projects))
  const taken = listed.kind === 'found' ? listed.value.map(({ name }) => name) : []
  return [{ kind: 'synced', ...synced, ...wayOut({ folder: workspace, projects, taken }) }]
}

async function noteRefused($: EngineInterface, folder: string): Promise<Notes> {
  const name = await refusedPlaceOf($, folder)
  if (name === null) return []
  // The top of a repository counts as the folder, and the person may have opened one further down.
  const isOpened = (await spellPath($, await $.session.root())) === folder
  return [{ kind: 'refusedPlace', name, repository: isOpened ? null : below(folder, '.git') }]
}

async function noteUncommitted($: EngineInterface, folder: string): Promise<Notes> {
  // Without `-z` git writes a name with a space or a letter outside ASCII in quotes, and without `-unormal` a setting of
  // the person's can leave the new files out. A project further down is a link to one of its commits here, so what is
  // changed inside it is no file of this folder's to commit. Once it stands at another commit, that is.
  const answer = await git($, folder, ['status', '--porcelain', '-z', '-unormal', '--ignore-submodules=dirty'])
  // One that is longer than a call gives back ends in the middle of a path.
  if (answer === 'missing' || answer.exitCode !== 0 || answer.isCut) {
    throw new Error(answer === 'missing' ? answer : answer.stderr)
  }
  const entries = answer.stdout.split('\0').filter((entry) => entry !== '')
  const paths: string[] = []
  for (let at = 0; at < entries.length; at += 1) {
    const entry = entries[at] ?? ''
    paths.push(entry.slice(3))
    // The old name of a file that was renamed or copied stands behind it, as an entry of its own.
    if (/[RC]/.test(entry.slice(0, 2))) at += 1
  }
  return paths.length === 0 ? [] : [{ kind: 'uncommitted', paths }]
}

/** Looks for repositories further down, the nearest folders first, and into none that it finds. */
async function noteInner($: EngineInterface, { place, signal }: Scope): Promise<Walk> {
  const end = (await $.clock.now()) + mostTime
  const top = place.workspace
  const found: string[] = []
  const waiting = [top]
  let bytes = 0
  while (waiting.length > 0 && bytes < tooLargeFrom && !signal.aborted && (await $.clock.now()) < end) {
    const list = async (folder: string) => ({ folder, listed: await reach($, folder, $.fs.list(folder)) })
    for (const { folder, listed } of await Promise.all(waiting.splice(0, atOnce).map(list))) {
      // One that nobody may list, or that is gone by now, is passed over.
      const entries = listed.kind === 'found' ? listed.value : []
      if (folder !== top && entries.some(({ name }) => name === '.git')) {
        found.push(folder)
        continue
      }
      for (const { name, kind, size } of entries) {
        bytes += size
        // A link is none, so the walk stays in the folder.
        if (kind === 'dir' && name !== '.git') waiting.push(below(folder, name))
      }
    }
  }
  return {
    notes: found.length === 0 ? [] : [{ kind: 'innerRepository', paths: found }],
    size: bytes,
    cutAt: waiting.length > 0 ? bytes : null,
  }
}
