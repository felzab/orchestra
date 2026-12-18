// What a conversation does when another one has taken its folder.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Scope } from '../core/types.ts'

/** Run at the start of each turn of the main conversation. It gives the sentence a replaced conversation says once. */
export function stepBack($: EngineInterface, scope: Scope): Promise<string | null> {
  return notBuilt($, scope)
}
