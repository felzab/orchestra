// Where an agent of orchestra's reads outside its tree and what it may change: the one answer for the verdict on a tool
// call and for both fences. Beside it, what the main conversation reads there.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { scratchFolder, sessionCacheFolder, settingsFile, workFile, workFolder } from '../core/paths.ts'
import { admittedPlaces, type AdmittedPlace, liesIn } from '../core/places.ts'
import { asWork, type Work } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { dispatchSteps } from '../text/dispatch.ts'
import { editFenceSteps } from '../text/edit-fence.ts'
import { canBeOwn, findStarted, lookFor, ownTypeOf } from './agents.ts'
import { historyOf } from './history.ts'
import { findRoots, readJson } from './store.ts'
import { treeOf } from './tree-record.ts'
import { spellOrNull, spellPath } from './workspace.ts'

export interface OwnPlaces {
  /** Its session's folder under the cache root, spelled as `spellPath` does, or `null` where it has none to read. */
  readonly session: string | null
  /** The other folders it reads, as orchestra puts them together: whoever compares a path spells them. */
  readonly reads: readonly string[]
  /** Its scratch folder, spelled, or `null` where it has none to write in. */
  readonly scratch: string | null
  /** The places it may change, for whoever refuses a change: found when it is called, since a read needs none of them. */
  readonly changes: () => Promise<readonly OwnPlace[]>
}

/** A place an agent may change, spelled. */
interface OwnPlace {
  readonly kind: AdmittedPlace['kind']
  readonly path: string
}

/**
 * The places of the agent of this id, or `null` for one that is not orchestra's. One that no entry of `started/` names, as
 * one `override` let start without an order, has its tree and the session's scratchpad. One whose work another
 * conversation has taken, after a clear too, has its tree alone. Where that entry cannot be read it throws: Claude Code
 * then asks, and the person is told once which file keeps the agent's reads shut.
 */
export async function placesOf($: EngineInterface, scope: Scope, agentId: string): Promise<OwnPlaces | null> {
  // The list's type decides where it names the agent, and the record of its spawn where it does not.
  const listed = (await $.agent.list()).find(({ id }) => id === agentId)
  if (listed !== undefined && !canBeOwn(listed.type)) return null
  const started = await findStarted($, agentId)
  if (started.kind === 'unreadable') throw new StepFailed(dispatchSteps.started, new Error(started.file.cause))
  const entry = started.kind === 'found' ? started.value : null
  const type = ownTypeOf(listed?.type) ?? ownTypeOf(entry?.type)
  if (type === null) return null
  const { roots } = scope.place
  const standing = entry === null ? null : await lookFor($, scope, entry.conversation)
  const isTaken = standing?.kind === 'replaced' || standing?.kind === 'unknown'
  const kept = isTaken ? null : entry
  // One whose look is refused, or that a link leads nowhere, admits nothing and takes nothing from the others.
  // The scratch folder is put together below the session folder's spelling, and not spelled through links of its own, so
  // that a link at `scratch/` or at the scratch folder leads no write elsewhere: Claude Code's own allow, too, applies only
  // where both the asked path and the file it resolves to match (permissions, "Symlinks"). A name that holds `..` admits
  // nothing, since no spelled path holds one.
  const session = kept === null ? null : await spellOrNull($, sessionCacheFolder(roots, kept.work, kept.session))
  const scratch = kept === null || session === null ? null : scratchFolder(session, kept.name)
  const changes = async (): Promise<readonly OwnPlace[]> => {
    const places = admittedPlaces({
      type,
      // The data root holds no log, so the tree of an agent without a work is found by its id alone.
      tree: await findTree($, scope, agentId, entry === null ? roots.data : workFolder(roots, entry.work)),
      scratch,
      session: isTaken ? {} : await $.session.info(),
    })
    const found: OwnPlace[] = []
    for (const { kind, path: given } of places) {
      const path = kind === 'scratch' || given === null ? given : await spellOrNull($, given)
      if (path !== null) found.push({ kind, path })
    }
    return found
  }
  const reads = kept === null ? [] : [workFolder(roots, kept.work), ...ownPages($)]
  return { session, reads, scratch, changes }
}

/**
 * Whether a path, spelled as `spellPath` does, is what the main conversation reads in every project: the plugin with all
 * that lies in it, or the person's settings.
 */
export async function isForEveryProject($: EngineInterface, path: string): Promise<boolean> {
  const [plugin, settings] = await Promise.all([
    spellOrNull($, $.plugin.root),
    spellOrNull($, settingsFile(await findRoots($))),
  ])
  return (plugin !== null && liesIn(path, plugin)) || path === settings
}

/**
 * The work whose folder under the data root or the cache root a path is, or lies in, spelled as `spellPath` does. It is
 * `null` for each root itself, for a folder beside the works, and where the work's record is a copy or cannot be read.
 */
export async function workAt($: EngineInterface, path: string): Promise<Work | null> {
  const roots = await findRoots($)
  for (const root of [roots.data, roots.cache]) {
    const folder = await spellOrNull($, root)
    if (folder === null || !path.startsWith(`${folder}/`)) continue
    const [name = ''] = path.slice(folder.length + 1).split('/')
    const read = await readJson($, workFile(workFolder(roots, name)), asWork)
    return read.kind === 'found' && read.value.name === name ? read.value : null
  }
  return null
}

/** The folders of orchestra's own pages that an agent reads. */
function ownPages($: EngineInterface): readonly string[] {
  return ['guide', 'jobs', 'checklists'].map((folder) => `${$.plugin.root}/${folder}`)
}

const mainCheckouts = new Map<string, string>()

/**
 * The main checkout of a folder with git, spelled, and the folder itself where it has none. A process works it out once for
 * each: that starts git several times, and each change of a file by an agent needs it. A folder without git yet is not
 * kept, since it may get git within the session.
 */
export async function mainCheckoutOf($: EngineInterface, workspace: string): Promise<string> {
  const known = mainCheckouts.get(workspace)
  if (known !== undefined) return known
  const history = await historyOf($, workspace)
  // Nobody knows then where the main checkout is, and the agent would be refused in its own tree.
  if (history.git === 'unreadable') throw new StepFailed(editFenceSteps.listWorktrees, new Error(history.refusal))
  if (history.git !== 'yes') return workspace
  const root = history.mainCheckout === null ? workspace : await spellPath($, history.mainCheckout)
  mainCheckouts.set(workspace, root)
  return root
}

/**
 * The agent's own tree, or `null` where none stands. It lies under the main checkout, also for a session in a linked
 * worktree. A tree stands where its `.git` does, since a tree git removed can leave its folder behind.
 */
async function findTree(
  $: EngineInterface,
  scope: Scope,
  agentId: string,
  folder: string,
): Promise<{ readonly path: string } | null> {
  const root = await mainCheckoutOf($, scope.place.workspace)
  const { path } = await treeOf($, { agentId, root, folder })
  return (await $.fs.exists(`${path}/.git`)) ? { path } : null
}
