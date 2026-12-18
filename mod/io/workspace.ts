// The folder a conversation runs in, in one spelling.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'

export interface Workspace {
  /** The checkout's top, in a linked worktree that worktree's, or outside git the folder. */
  readonly path: string
  readonly isInGit: boolean
  /** Whether it lies on a network location, where orchestra does not work. */
  readonly isOnNetwork: boolean
}

export function findWorkspace($: EngineInterface, folder: string): Promise<Workspace> {
  return notBuilt($, folder)
}

/** One spelling for any path that is compared with another. */
export function spellPath($: EngineInterface, path: string): Promise<string> {
  return notBuilt($, path)
}

export function listBranches($: EngineInterface, folder: string): Promise<readonly string[]> {
  return notBuilt($, folder)
}
