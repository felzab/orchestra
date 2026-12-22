// What orchestra left outside its own two folders, as it is removed for good.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/** One thing outside, by its path or its address. */
interface Outside {
  readonly thing: string
  /** Why it stays and how it is deleted, or `null` where `takeOutside` takes it away. */
  readonly stays: string | null
}

/** Each thing outside that orchestra made for this work, or for every work where `work` is `null`. */
export function listOutside($: EngineInterface, scope: Scope, work: string | null): Promise<readonly Outside[]>
export function listOutside(): Promise<readonly Outside[]> {
  return Promise.resolve([])
}

/** Takes away what `listOutside` names as going, and gives a sentence for each. */
export function takeOutside($: EngineInterface, scope: Scope, work: string | null): Promise<readonly string[]>
export function takeOutside(): Promise<readonly string[]> {
  return Promise.resolve([])
}
