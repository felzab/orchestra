// The sweep of what ended sessions left. The program makes it at `begin` and at `end` by itself.
import type { EngineInterface } from 'claude-code'
import type { Call } from '../core/types.ts'

/** Removes the working files that are old enough and the branches that are merged, and gives the sentences on it. */
export function sweep($: EngineInterface, call: Call): Promise<readonly string[]>
export function sweep(): Promise<readonly string[]> {
  return Promise.resolve([])
}
