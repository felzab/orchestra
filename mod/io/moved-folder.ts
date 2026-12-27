// The works whose folder is gone, as after a move or a rename, and how they come to the folder the person is in. The recipe
// is that of docs/state.md, "The project's folder was moved or renamed".
import type { EngineInterface } from 'claude-code'
import { agentsFolder, keyOf, waitingFolder, workFile, workFolder, writtenFolder } from '../core/paths.ts'
import { asHelper, asWork, asWrittenThing, type Work } from '../core/records.ts'
import type { Call, Gathered, Scope, Unreadable, Written } from '../core/types.ts'
import { movedFolderTexts } from '../text/moved-folder.ts'
import { git } from './git.ts'
import { historyOf } from './history.ts'
import { mainCheckoutOf } from './own-places.ts'
import { remoteOf } from './remote.ts'
import { takeHeld } from './remove-held.ts'
import { changeJson, createText, isTemporary, reach, readEntries, readText, removeFile } from './store.ts'
import { waitingPlace } from './waiting.ts'
import { endUnwritten, nameFile } from './work.ts'
import { spellOrNull } from './workspace.ts'

const treesFolder = '/.claude/worktrees'

/**
 * Whether the folder that stood at this path is gone, or is `here` by now: an old spelling leads to it after a rename in
 * upper and lower case alone, and so does a link that was left. A path that cannot be read, as on a drive that does not
 * answer, is not known to be gone.
 */
export async function isGone($: EngineInterface, path: string, here: string): Promise<boolean> {
  const found = await reach($, path, $.fs.stat(path))
  return found.kind === 'missing' || (found.kind === 'found' && (await spellOrNull($, path)) === here)
}

/** When a work was last worked on, as its record says. */
export function lastDayOf({ sessions, createdAt }: Work): string {
  const last = sessions.at(-1)
  return last?.end ?? last?.conversations.at(-1)?.since ?? last?.start ?? createdAt
}

/** The unfinished works whose folder is gone: those with this checkout's remote first, and the newest first among each. */
export async function findMoved($: EngineInterface, scope: Scope, works: readonly Work[]): Promise<readonly Work[]> {
  const unfinished = works.filter(({ end }) => end === null)
  // Side by side, so that several drives that do not answer cost the wait of one.
  const gone = await Promise.all(unfinished.map(({ workspace }) => isGone($, workspace, scope.place.workspace)))
  const moved = unfinished.filter((_work, index) => gone[index])
  if (moved.length === 0) return []
  const here = await remoteOf($, scope.place.workspace)
  const isOfHere = ({ remote }: Work): number => (remote !== null && remote === here ? 1 : 0)
  const timeOf = (work: Work): number => Date.parse(lastDayOf(work))
  return moved.sort((one, other) => isOfHere(other) - isOfHere(one) || timeOf(other) - timeOf(one))
}

/** The same place in the new folder, or `null` for a path that lay outside the old one. */
const placeIn = (path: string, from: string, to: string): string | null =>
  path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : null

type Brought =
  /** `folder` is the one the record of the work names now. */
  { readonly kind: 'goes'; readonly folder: string } | { readonly kind: 'stops'; readonly text: string }

/**
 * Writes the new place into all that is kept of the folder `work` had, for every work of that one. Each step passes over
 * what is done already, and the record of `work` itself comes last, so the same call finishes one that was cut short. It
 * stops where something could not be written or Git does not answer. What the person hears goes into the notes.
 */
export async function bringHere(
  $: EngineInterface,
  call: Call,
  work: Work,
  all: Gathered<Work>,
): Promise<Brought> {
  const { roots, workspace: here } = call.place
  const stops = (text: string): Brought => ({ kind: 'stops', text })
  const history = await historyOf($, here)
  if (history.git === 'unreadable') return stops(movedFolderTexts.gitRefuses(history.refusal))
  // The agents' copies and what orchestra made in Git are the main checkout's, also for a work in a linked worktree.
  const main = await mainCheckoutOf($, here)
  const [project = ''] = work.workspace.split(`${treesFolder}/`)
  // A worktree can be gone by itself. Its project then stands where it stood, and what lies there for it is not moved onto itself.
  const isInside = project !== work.workspace && project !== main && (await isGone($, project, main))
  const from = isInside ? project : work.workspace
  const own = isInside ? placeIn(work.workspace, from, main) : null
  const stands = own === null ? null : await reach($, own, $.fs.exists(`${own}/.git`))
  const folder = own !== null && stands?.kind === 'found' && stands.value ? own : here
  const newPlaceOf = (old: string): string | null => (old === work.workspace ? folder : placeIn(old, from, main))

  // Nobody works in a folder that is gone, so whoever has the one here bars nothing.
  const scope: Scope = { ...call, whatBars: () => Promise.resolve(null) }
  const others = all.items.filter((one) => one.name !== work.name && newPlaceOf(one.workspace) !== null)
  const works = [...others, work]
  const fault =
    // One that another program holds may be of this folder too.
    stoppedBy(all.unreadable) ??
    (await moveTargets($, scope, from, main)) ??
    (await freeFolders($, scope, works)) ??
    (await moveWaiting($, scope, from)) ??
    (await repairTrees($, call, main))
  if (fault !== null) return stops(fault)
  for (const { name } of works) {
    const kept = await moveTrees($, scope, agentsFolder(workFolder(roots, name)), from, main)
    if (kept !== null) return stops(kept)
  }
  for (const { name } of works) {
    const written = await changeJson($, scope, workFile(workFolder(roots, name)), asWork, (old) => {
      const workspace = old === null ? null : newPlaceOf(old.workspace)
      return workspace === null ? null : { workspace }
    })
    const kept = stopOf(written)
    if (kept !== null) return stops(kept)
  }
  const names = others.map(({ name }) => name)
  call.notes.push(movedFolderTexts.brought(work.name, names, work.workspace, folder))
  return { kind: 'goes', folder }
}

const stopOf = (written: Written): string | null => endUnwritten(written)?.text ?? null

/** The sentence on the first file that a later call may read. A damaged one is named by the answer and stops nothing. */
function stoppedBy(unreadable: readonly Unreadable[]): string | null {
  const file = unreadable.find(({ cause }) => cause === 'held' || cause === 'slow')
  return file === undefined ? null : nameFile(file)
}

/** What orchestra made in the project, as its Git. */
async function moveTargets($: EngineInterface, scope: Scope, from: string, to: string): Promise<string | null> {
  const folder = writtenFolder(scope.place.roots)
  const { items, unreadable } = await readEntries($, folder, asWrittenThing)
  const shut = stoppedBy(unreadable)
  if (shut !== null) return shut
  for (const { id, value } of items) {
    const target = placeIn(value.target, from, to)
    if (target === null) continue
    const written = await changeJson($, scope, `${folder}/${id}.json`, asWrittenThing, (old) =>
      old === null ? null : { target },
    )
    const kept = stopOf(written)
    if (kept !== null) return kept
  }
  return null
}

async function freeFolders($: EngineInterface, scope: Scope, works: readonly Work[]): Promise<string | null> {
  for (const { name } of works) {
    const kept = await takeHeld($, scope, name)
    if (kept !== null) return kept
  }
  return null
}

/** Each file by itself, as it stands, since the project may have a list in the new place already. */
async function moveWaiting($: EngineInterface, scope: Scope, from: string): Promise<string | null> {
  const old = waitingFolder(scope.place.roots, await keyOf(from))
  const listed = await reach($, old, $.fs.list(old))
  if (listed.kind === 'unreadable') return nameFile(listed.file)
  const names = listed.kind === 'found' ? listed.value.map(({ name }) => name).filter((name) => !isTemporary(name)) : []
  // Asked only where something is to move, since it throws where Git refuses the folder.
  const place = names.length === 0 ? '' : await waitingPlace($, scope.place)
  for (const name of names) {
    const text = await readText($, `${old}/${name}`)
    if (text.kind === 'unreadable') return nameFile(text.file)
    if (text.kind === 'missing') continue
    const made = await createText($, scope, `${place}/${name}`, text.value)
    const kept = (made.kind === 'taken' ? null : stopOf(made)) ?? stopOf(await removeFile($, scope, `${old}/${name}`))
    if (kept !== null) return kept
  }
  return null
}

/**
 * Tells Git where each copy of the project under `.claude/worktrees/` lies now, and notes Git's words where it does not
 * take one. Without Git it stops, since nobody would tell Git later. `git worktree repair <path>...` is Git's own way after main checkout and worktrees were moved together
 * (https://git-scm.com/docs/git-worktree). It goes on behind a copy it cannot repair.
 */
async function repairTrees($: EngineInterface, { notes }: Call, to: string): Promise<string | null> {
  const folder = `${to}${treesFolder}`
  const listed = await reach($, folder, $.fs.list(folder))
  if (listed.kind !== 'found') return listed.kind === 'missing' ? null : nameFile(listed.file)
  const paths = listed.value.map(({ name }) => `${folder}/${name}`)
  const stand = await Promise.all(paths.map((path) => reach($, path, $.fs.stat(`${path}/.git`))))
  const trees = paths.filter((_path, index) => {
    const git = stand[index]
    return git?.kind === 'found' && git.value.kind === 'file'
  })
  if (trees.length === 0) return null
  const answer = await git($, to, ['worktree', 'repair', ...trees])
  if (answer === 'missing') return movedFolderTexts.gitMissing
  const lines = answer.stderr.trim().split('\n')
  const refused = lines.filter((line) => !line.startsWith('repair: '))
  if (answer.exitCode !== 0) notes.push(movedFolderTexts.notRepaired(refused.join('\n')))
  return null
}

/** The path of its copy in the record of each agent. */
async function moveTrees(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  from: string,
  to: string,
): Promise<string | null> {
  const { items, unreadable } = await readEntries($, folder, asHelper)
  const shut = stoppedBy(unreadable)
  if (shut !== null) return shut
  for (const { id, value } of items) {
    const tree = placeIn(value.tree ?? '', from, to)
    if (tree === null) continue
    const written = await changeJson($, scope, `${folder}/${id}.json`, asHelper, (old) => (old === null ? null : { tree }))
    const kept = stopOf(written)
    if (kept !== null) return kept
  }
  return null
}
