// Orchestra's own failure never stops the person, Claude or an agent.
//
// Each handler runs through `guard`, which alone sees the error's stack, and each registration in mod/index.ts carries a
// `.catch` that calls `afterFault` and lets the action go on by `next(e)`. There alone a second `next(e)` runs nothing
// twice, and a handler that ran out of its time comes there without having thrown.
import type { EngineInterface, HookFailure } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { FaultPlace } from '../core/fault.ts'
import type { Scope } from '../core/types.ts'

export interface Told {
  /** The sentence on the fault. The answer of an operation holds it each time. */
  readonly text: string
  /** Whether this conversation hears of this fault for the first time. */
  readonly isFirst: boolean
}

/**
 * Records one fault. `scope` is `null` where the fault came up before the folder was known. It writes with a signal of
 * its own, since the handler's may be aborted by now. It never throws.
 */
export function recordFault($: EngineInterface, scope: Scope | null, error: unknown, place: FaultPlace): Promise<Told> {
  return notBuilt($, scope, error, place)
}

/**
 * Runs a handler, which hands its scope to `know` as soon as it has one. Where the handler throws, the fault is recorded,
 * the person is shown its sentence the first time, and the error is thrown on to the registration's `.catch`.
 */
export function guard<T>(
  $: EngineInterface,
  place: FaultPlace,
  run: (know: (scope: Scope) => void) => Promise<T>,
): Promise<T> {
  return notBuilt($, place, run)
}

/** For a `.catch`: records a handler that ran out of its time, which `guard` did not see, and gives the sentence. */
export function afterFault($: EngineInterface, place: FaultPlace, failure: HookFailure): Promise<string> {
  return notBuilt($, place, failure)
}
