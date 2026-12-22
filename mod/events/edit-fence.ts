// The fence over the tools that change a file.
import type { EngineInterface } from 'claude-code'
import { liesIn } from '../core/places.ts'
import type { FileCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'
import { git } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import { placesOf } from '../io/own-places.ts'
import { spellPath } from '../io/workspace.ts'
import { editFenceTexts } from '../text/edit-fence.ts'

/** Why this change is refused: an agent's outside its places, or the coordinator's beside its worktree; or `null`. */
export async function fenceEdit($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null> {
  const path = await spellPath($, await wholePath($, call.path))
  if (call.agentId === null) {
    const copy = await copyOf($, scope, path)
    return copy === null ? null : { reason: editFenceTexts.mainCheckout(path, copy), instead: null, isPassable: true }
  }
  const places = await placesOf($, scope, call.agentId)
  if (places === null || places.changes.some((place) => place.path !== null && liesIn(path, place.path))) return null
  return { reason: editFenceTexts.outside(path), instead: null, isPassable: false }
}

/** The path as the tool reads it: `~` as the home folder, and a relative one from the caller's own folder. */
async function wholePath($: EngineInterface, path: string): Promise<string> {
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
 * worktree, and else `null`. Whatever lies below `.claude/worktrees/` is a tree of its own.
 */
async function copyOf($: EngineInterface, scope: Scope, path: string): Promise<string | null> {
  const { workspace } = scope.place
  if (liesIn(path, workspace)) return null
  const history = await historyOf($, workspace)
  if (history.git !== 'yes' || history.mainCheckout === null) return null
  const main = await spellPath($, history.mainCheckout)
  if (!liesIn(path, main) || liesIn(path, `${main}/.claude/worktrees`)) return null
  // A bare repository has worktrees too, and no checkout beside them. A worktree may stand elsewhere below the main one.
  const listed = await git($, main, ['worktree', 'list', '--porcelain'])
  if (listed === 'missing' || listed.exitCode !== 0 || /^bare$/m.test(listed.stdout)) return null
  const [, ...others] = [...listed.stdout.matchAll(/^worktree (.+)$/gm)].map(([, folder = '']) => folder)
  const trees = await Promise.all(others.map((folder) => spellPath($, folder)))
  return trees.some((tree) => liesIn(path, tree)) ? null : `${workspace}${path.slice(main.length)}`
}
