// What an agent left uncommitted, kept on a branch before its tree goes.
import type { EngineInterface } from 'claude-code'
import type { Helper } from '../core/records.ts'
import type { Phase, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/**
 * Each branch that stays, with its last commit, as the log's line `discarded` holds them. Two stay where the tree stood on
 * no branch and the one it was made with holds a commit of its own: that one, and the new one cut for the detached work.
 */
interface Kept {
  readonly branches: readonly { readonly branch: string; readonly tip: string }[]
}

/** Commits what the agent's tree holds uncommitted, with this message, and names what the sweep may take later. */
export function keepWork($: EngineInterface, scope: Scope, agent: Helper, message: string): Promise<Phase<Kept>>
export function keepWork(): Promise<Phase<Kept>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
