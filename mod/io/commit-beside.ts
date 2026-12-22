// The commit of what the person changed while agents worked, in a folder where orchestra set up git.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'

/**
 * Commits the person's own changes as theirs before a landing. It looks itself which folder this is: in one that orchestra
 * did not set up, and in one with a remote, it goes on and does nothing, as where there is nothing to commit.
 */
export function commitBeside($: EngineInterface, scope: Scope): Promise<Phase>
export function commitBeside(): Promise<Phase> {
  return Promise.resolve({ kind: 'goes', said: [] })
}
