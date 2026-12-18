// The works of a folder. No list of them is kept, so they are read anew.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Work } from '../core/records.ts'
import type { Gathered, Scope } from '../core/types.ts'

/**
 * The works without an end that name this folder, and those that were copied away from it, whose `workspace` is another.
 * Only the start of a session and `begin` may call it, since it reads every work there is.
 */
export function findWorks($: EngineInterface, scope: Scope): Promise<Gathered<Work>> {
  return notBuilt($, scope)
}
