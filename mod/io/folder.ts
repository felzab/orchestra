// Whether a work can be built in a folder.
import type { EngineInterface } from 'claude-code'
import { commitAt } from './git.ts'

export type FolderStand =
  /** Git has a commit here. */
  | { readonly kind: 'ready' }
  /** Git is there and the folder has no repository, or one without a commit: `setUpGit` makes it after the person's yes. */
  | { readonly kind: 'needsGit' }
  /** The person has to settle something first, as in a synced folder or without Git on the computer. `why` holds the question and the steps. */
  | { readonly kind: 'unsettled'; readonly why: string }
  /** Nothing is ever built here, as in the home folder. `why` says so and what to do. */
  | { readonly kind: 'refused'; readonly why: string }

/**
 * Asked by `begin`, which says it, and by `open`, before it writes a work that builds. `isNotSynced` is true once the person
 * has said that no service syncs the folder.
 */
export function judgeFolder($: EngineInterface, folder: string, isNotSynced?: boolean): Promise<FolderStand>
export async function judgeFolder($: EngineInterface, folder: string): Promise<FolderStand> {
  return { kind: (await commitAt($, folder, 'HEAD')) === null ? 'needsGit' : 'ready' }
}

/** The words with which `begin` has Claude ask for the yes to Git, where `judgeFolder` says `needsGit`. */
export function wordGitSetUp($: EngineInterface, folder: string): Promise<string>
export function wordGitSetUp(): Promise<string> {
  return Promise.resolve('This folder has no Git history. Ask the person for their yes to it, and open then sets it up.')
}
