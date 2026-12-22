// The size at which Claude Code compacts this conversation.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/** Sets the window of a conversation that has taken a work. Nothing sets it yet. */
export function setWindow(_$: EngineInterface, _scope: Scope): Promise<void> {
  return Promise.resolve()
}
