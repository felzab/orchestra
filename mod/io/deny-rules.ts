// The person's rules on their files, as Claude Code itself answers them.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/**
 * What a rule of the person's says of reading or changing the file at this path of the session's checkout. It rejects where
 * the question fails, and each caller decides what then happens: an agent's call goes on, and a commit leaves the file out.
 */
export function ruleFor(
  $: EngineInterface,
  scope: Scope,
  use: 'read' | 'change',
  original: string,
): Promise<'deny' | 'ask' | null>
export function ruleFor(): Promise<'deny' | 'ask' | null> {
  // No file counts as free until the rules are asked.
  return Promise.resolve('deny')
}
