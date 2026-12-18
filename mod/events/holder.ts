// What a conversation does when another one has taken its folder.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Scope } from '../core/types.ts'

/** Run at the start of each turn of the main conversation. It gives the sentence a replaced conversation says once. */
export function stepBack($: EngineInterface, scope: Scope): Promise<string | null> {
  return notBuilt($, scope)
}

/** Run at `session.end` with the id of the conversation that ended. It calls nothing, since the time there is short. */
export function noteEnd(conversation: string, reason: string): void {
  notBuilt(conversation, reason)
}
