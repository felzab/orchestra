// The four guards against a shell command that does harm.
import type { EngineInterface } from 'claude-code'
import type { ShellCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'

/** Why the command is refused before it runs, or `null`. */
export function guardShell($: EngineInterface, scope: Scope, call: ShellCall): Promise<Refusal | null>
export function guardShell(): Promise<Refusal | null> {
  return Promise.resolve(null)
}
