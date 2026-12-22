// The person's yes to a command of the project's file.
import type { EngineInterface } from 'claude-code'
import type { Approval, Scope } from '../core/types.ts'

/**
 * Whether this command may run here. Where the person has not seen it as it stands, it is shown to them in a dialog first,
 * and calls that come while the dialog stands wait for its answer. With `mayAsk` false no dialog is shown, and a command the
 * person has not judged is `unasked`: so the set-up of a tree asks, since the `Agent` call before it has put the question.
 */
export function mayRun($: EngineInterface, scope: Scope, command: string, mayAsk?: boolean): Promise<Approval>
export function mayRun(): Promise<Approval> {
  return Promise.resolve('unasked')
}
