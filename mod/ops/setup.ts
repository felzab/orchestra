// The set-up: which questions its dialogs ask, and what is said after them.
import type { EngineInterface } from 'claude-code'

/** What `begin` says first where the person was never asked how orchestra is to work: to ask them now, and how. Else `null`. */
export function offerSetUp($: EngineInterface): Promise<string | null>
export function offerSetUp(): Promise<string | null> {
  return Promise.resolve(null)
}
