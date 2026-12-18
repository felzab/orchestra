// Takes the secrets out of the person's words before they are written to any file.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Scope } from '../core/types.ts'

export interface Masked {
  readonly text: string
  /** Whether something was taken out, which the person is told once. */
  readonly isMasked: boolean
}

export function maskWords($: EngineInterface, scope: Scope, text: string): Promise<Masked> {
  return notBuilt($, scope, text)
}
