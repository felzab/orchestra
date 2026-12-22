// Whether sessions work on the one branch of the folder.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/** Whether orchestra set this folder's git up and it has no remote: its sessions then cut no branch of their own. */
export function isHomeBranch($: EngineInterface, scope: Scope): Promise<boolean>
export function isHomeBranch(): Promise<boolean> {
  return Promise.resolve(false)
}
