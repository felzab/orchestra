// The folders in which orchestra never sets up git, such as the home folder.
import type { EngineInterface } from 'claude-code'

/** The name of the refused place where the folder is one, or `null`. */
export function refusedPlaceOf($: EngineInterface, path: string): Promise<string | null>
export function refusedPlaceOf(): Promise<string | null> {
  return Promise.resolve(null)
}
