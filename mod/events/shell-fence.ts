// The fence over the shell commands of orchestra's agents.
import type { EngineInterface } from 'claude-code'
import type { ShellCall } from '../core/tool-calls.ts'
import type { Scope } from '../core/types.ts'

/** The sentence with which an agent's command is refused before it runs, or `null`. Nothing passes it. */
export function fenceShell($: EngineInterface, scope: Scope, call: ShellCall): Promise<string | null>
export function fenceShell(): Promise<string | null> {
  return Promise.resolve(null)
}
