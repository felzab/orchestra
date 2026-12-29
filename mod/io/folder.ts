// Whether a work can be built in a folder.
import type { EngineInterface } from 'claude-code'
import { commitAt } from './git.ts'

export type FolderStand =
  /** Git has a commit here. */
  | { readonly kind: 'ready' }
  /** Git is there and the folder has no repository, or one without a commit: `setUpGit` makes it after the person's yes. */
  | { readonly kind: 'needsGit' }
  /** Nothing is built here, as in a synced folder, in the home folder or without Git on the computer. `why` says so and what to do. */
  | { readonly kind: 'refused'; readonly why: string }

/** Asked by `begin`, which says it, and by `open`, before it writes a work that builds. */
export async function judgeFolder($: EngineInterface, folder: string): Promise<FolderStand> {
  return { kind: (await commitAt($, folder, 'HEAD')) === null ? 'needsGit' : 'ready' }
}
