// An agent's own commits, which draw no question.
import type { EngineInterface } from 'claude-code'
import type { ShellCall } from '../core/tool-calls.ts'
import type { Scope } from '../core/types.ts'

/** Whether the whole command is an `add`, a `commit` or the merge of its order, by an agent in its own tree. */
export function mayCommit($: EngineInterface, scope: Scope, call: ShellCall): Promise<boolean>
export function mayCommit(): Promise<boolean> {
  return Promise.resolve(false)
}
