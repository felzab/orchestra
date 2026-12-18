// Which conversation works in a folder: the newest word of the person decides.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Held } from '../core/records.ts'
import type { Call, Found, Refusal, Scope, Written } from '../core/types.ts'

/** Whether a call may go on in its folder. Whoever it may then takes the folder with `takeFolder`. */
export type Settled =
  /** `note` is the sentence on the work last worked on there, or `null` where there is nothing to say. */
  | { readonly kind: 'free'; readonly note: string | null }
  /** The person was asked and said no. Nothing is changed, and `answer` says where the work goes on. */
  | { readonly kind: 'no'; readonly answer: string }
  | { readonly kind: 'declined'; readonly refusal: Refusal }

export function readHeld($: EngineInterface, scope: Scope): Promise<Found<Held>> {
  return notBuilt($, scope)
}

/**
 * Settles the folder for a call that changes the work, with one question to the person where the other conversation is
 * still at work. `work` is the work the call goes on with, or `null` for a new one. The registry calls it for every
 * operation but `begin` and `open`, which call it themselves.
 */
export function settleFolder($: EngineInterface, call: Call, work: string | null): Promise<Settled> {
  return notBuilt($, call, work)
}

/**
 * Writes this conversation into the folder's file and adds it to the work's session that has no recorded end. State that
 * was read before is read again afterwards.
 */
export function takeFolder($: EngineInterface, scope: Scope, work: string): Promise<Written> {
  return notBuilt($, scope, work)
}

/** Where this conversation stands towards the folder: it holds it, it was replaced there, or it never held it. */
export type Standing =
  { readonly kind: 'holds' } | { readonly kind: 'replaced'; readonly by: Held } | { readonly kind: 'stranger' }

export function look($: EngineInterface, scope: Scope): Promise<Standing> {
  return notBuilt($, scope)
}
