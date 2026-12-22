// Whether a service syncs a folder, in which orchestra builds nothing.
import type { EngineInterface } from 'claude-code'
import type { Synced } from '../core/folder.ts'

/** Which service syncs the folder or one above it, or `null` for none. */
export function syncedOf($: EngineInterface, path: string): Promise<Synced | null>
export function syncedOf(): Promise<Synced | null> {
  return Promise.resolve(null)
}
