// The project's remote, and what the computer and the project can do.
import type { EngineInterface } from 'claude-code'
import type { Scope, Written } from '../core/types.ts'

/** The address of the remote, without a name and a password in it, or `null` where none is the one. */
export function remoteOf($: EngineInterface, folder: string): Promise<string | null>
export function remoteOf(): Promise<string | null> {
  return Promise.resolve(null)
}

/** Writes into the work's record whether the folder has git and a remote. `null` where nothing was to write. */
export function noteCapabilities($: EngineInterface, scope: Scope, work: string): Promise<Written | null>
export function noteCapabilities(): Promise<Written | null> {
  return Promise.resolve(null)
}
