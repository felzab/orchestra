// The one way a tree is removed, which no handler of an event takes.
import type { EngineInterface } from 'claude-code'
import type { AgentTree, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** Why a tree may go, which decides what is looked at before it does. */
type Reason = 'landed' | 'discarded' | 'unused'

type Removed =
  | { readonly kind: 'removed' }
  /** The tree stands as it was, and this sentence says why. */
  | { readonly kind: 'kept'; readonly why: string }

/** Removes the tree and, where the reason says so, its branch, and nothing that some branch does not hold. */
export function removeTree($: EngineInterface, scope: Scope, tree: AgentTree, reason: Reason): Promise<Removed>
export function removeTree(): Promise<Removed> {
  return Promise.resolve({ kind: 'kept', why: notYetTexts.step })
}
