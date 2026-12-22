// The person's yes to a command of the project's file.
import type { EngineInterface } from 'claude-code'
import type { Approval, Scope } from '../core/types.ts'

/**
 * Whether this command may run here. Where the person has not seen it as it stands, it is shown to them in a dialog first,
 * and calls that come while the dialog stands wait for its answer.
 */
export function mayRun($: EngineInterface, scope: Scope, command: string): Promise<Approval>
export function mayRun(): Promise<Approval> {
  return Promise.resolve('unasked')
}
