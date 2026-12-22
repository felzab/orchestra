// The project's remote.
import type { EngineInterface } from 'claude-code'

/** The address of the remote, without a name and a password in it, or `null` where none is the one. */
export function remoteOf($: EngineInterface, folder: string): Promise<string | null>
export function remoteOf(): Promise<string | null> {
  return Promise.resolve(null)
}
