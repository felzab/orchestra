// The set-up of git in a folder that has none.
import type { EngineInterface } from 'claude-code'
import type { Phase, Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** What the set-up leaves to say later. */
interface SetUpGit {
  /** Whether it filled in the name or the address that every commit bears. */
  readonly hasFilledName: boolean
}

/** Sets git up with one first commit of the folder as it is, or goes on where an earlier set-up was cut short. */
export function setUpGit($: EngineInterface, scope: Scope): Promise<Phase<SetUpGit>>
export function setUpGit(): Promise<Phase<SetUpGit>> {
  return Promise.resolve({ kind: 'stops', text: notYetTexts.step })
}
