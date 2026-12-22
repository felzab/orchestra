// The fence over the tools that change a file.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { liesIn } from '../core/places.ts'
import type { FileCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'
import { git } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import { placesOf } from '../io/own-places.ts'
import { spellPath } from '../io/workspace.ts'
import { editFenceSteps, editFenceTexts } from '../text/edit-fence.ts'

/** Why this change is refused: an agent's outside its places, or the coordinator's beside its worktree; or `null`. */
export async function fenceEdit($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null> {
  const path = await spellPath($, await wholePath($, call.path))
  if (call.agentId === null) {
    const copy = await copyOf($, scope, path)
    return copy === null ? null : { reason: editFenceTexts.mainCheckout(path, copy), instead: null, isPassable: true }
  }
  const places = await placesOf($, scope, call.agentId)
  if (places === null) return null
  const changes = await places.changes()
  if (changes.some((place) => liesIn(path, place.path))) return null
  return { reason: editFenceTexts.outside(path, changes), instead: null, isPassable: false }
}

/** The path as the tool reads it: `~` as the home folder, and a relative one from the caller's own folder. */
export async function wholePath($: EngineInterface, path: string): Promise<string> {
  const { platform } = await $.session.info()
  const isWindows = platform === 'windows'
  if (/^~(?:$|[\\/])/.test(path)) {
    const home = isWindows ? await $.env.get('USERPROFILE') : await $.env.get('HOME')
    return `${home ?? ''}${path.slice(1)}`
  }
  const isWhole = (isWindows ? /^(?:[\\/]|[A-Za-z]:)/ : /^\//).test(path)
  return isWhole ? path : `${await $.session.cwd()}/${path}`
}

/**
 * Where the session runs in a linked worktree and the path is a file of the main checkout, that file's copy in the
 * worktree, and else `null`. Whatever lies below `.claude/worktrees/` is a tree of its own, and what lies below `.git` is
 * the repository's, which every worktree shares. Where git does not answer it throws.
 */
async function copyOf($: EngineInterface, scope: Scope, path: string): Promise<string | null> {
  const { workspace } = scope.place
  if (liesIn(path, workspace)) return null
  const history = await historyOf($, workspace)
  // Nobody knows then whether it is a linked worktree.
  if (history.git === 'unreadable') throw new StepFailed(editFenceSteps.listWorktrees, new Error(history.refusal))
  if (history.git !== 'yes' || history.mainCheckout === null) return null
  const main = await spellPath($, history.mainCheckout)
  if (!liesIn(path, main) || ['.claude/worktrees', '.git'].some((own) => liesIn(path, `${main}/${own}`))) return null
  // A bare repository has worktrees too, and no checkout beside them. A worktree may stand elsewhere below the main one.
  const listed = await git($, workspace, ['worktree', 'list', '--porcelain'])
  if (listed === 'missing' || listed.exitCode !== 0) {
    throw new StepFailed(editFenceSteps.listWorktrees, new Error(listed === 'missing' ? listed : listed.stderr))
  }
  if (/^bare$/m.test(listed.stdout)) return null
  const [, ...others] = [...listed.stdout.matchAll(/^worktree (.+)$/gm)].map(([, folder = '']) => folder)
  // One on a drive that is not there, or behind a link that leads nowhere, holds no file.
  const trees = await Promise.all(others.map((folder) => spellPath($, folder).catch(() => null)))
  return trees.some((tree) => tree !== null && liesIn(path, tree)) ? null : `${workspace}${path.slice(main.length)}`
}
