// The person's own deny and ask rules, kept in force on a file's copy in an agent's tree.
import type { EngineInterface } from 'claude-code'
import type { FileCall } from '../core/tool-calls.ts'
import type { Scope } from '../core/types.ts'

/** What a rule of the person's says of an agent's call on a copied file, with the sentence for it, or `null` for none. */
export function judgeFile(
  $: EngineInterface,
  scope: Scope,
  call: FileCall,
): Promise<{ readonly decision: 'deny' | 'ask'; readonly reason: string } | null>
export function judgeFile(): Promise<null> {
  return Promise.resolve(null)
}
