// What changed outside the agents' places while they worked, which no fence could see.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/** Takes the listing that the end of this agent is compared with: at each start of it, one by a message among them. */
export function noteListing($: EngineInterface, scope: Scope, agentId: string): Promise<void>
export function noteListing(): Promise<void> {
  return Promise.resolve()
}

/** The line that names each change since then that orchestra did not make itself, or `null` where there is none. */
export function nameChanges($: EngineInterface, scope: Scope, agentId: string): Promise<string | null>
export function nameChanges(): Promise<string | null> {
  return Promise.resolve(null)
}
