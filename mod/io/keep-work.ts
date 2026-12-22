// What an agent left uncommitted, kept on a branch before its tree goes.
import type { EngineInterface } from 'claude-code'
import type { Helper } from '../core/records.ts'
import type { Phase, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** The branch that holds the work, and its last commit. */
interface Kept {
  readonly branch: string
  readonly tip: string
}

export function keepWork($: EngineInterface, scope: Scope, agent: Helper, message: string): Promise<Phase<Kept>>
export function keepWork(): Promise<Phase<Kept>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
