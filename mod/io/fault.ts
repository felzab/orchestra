// Orchestra's own failure never stops the person, Claude or an agent: every handler runs through `guard`.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { FaultPlace } from '../core/fault.ts'
import type { Scope } from '../core/types.ts'

/**
 * Records one fault. It gives the sentence for the person, or `null` where this conversation was told of this fault
 * before. `scope` is `null` where the fault came up before the folder was known. It never throws.
 */
export function recordFault(
  $: EngineInterface,
  scope: Scope | null,
  error: unknown,
  place: FaultPlace,
): Promise<string | null> {
  return notBuilt($, scope, error, place)
}

/** Runs a handler. Where it throws, the fault is recorded and `past` answers, which lets the guarded action go on. */
export async function guard<T>(
  $: EngineInterface,
  place: FaultPlace,
  run: () => Promise<T>,
  past: (told: string | null) => Promise<T>,
): Promise<T> {
  try {
    return await run()
  } catch (error) {
    return past(await recordFault($, null, error, place))
  }
}
