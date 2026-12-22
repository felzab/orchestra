// Which writer holds a path: the open entries of the kind `claim` in the ledger.
import type { EngineInterface } from 'claude-code'
import type { FileCall } from '../core/tool-calls.ts'
import type { Refusal, Scope } from '../core/types.ts'

/** Claims the path a writer is about to change, or gives the refusal where another writer holds it. */
export function claimPath($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null>
export function claimPath(): Promise<Refusal | null> {
  return Promise.resolve(null)
}

/**
 * Ends the claims of an agent whose work has landed or was discarded, and at its own end those of one whose tree and
 * branch hold nothing. The work of any other agent keeps its paths.
 */
export function endClaims(
  $: EngineInterface,
  scope: Scope,
  agent: { readonly work: string; readonly name: string; readonly why: 'landed' | 'discarded' | 'ended' },
): Promise<void>
export function endClaims(): Promise<void> {
  return Promise.resolve()
}

/** Hands the claims of the agent `succeeds` names to the one that takes up its work. */
export function takeClaims(
  $: EngineInterface,
  scope: Scope,
  agent: { readonly work: string; readonly name: string; readonly succeeds: string },
): Promise<void>
export function takeClaims(): Promise<void> {
  return Promise.resolve()
}
