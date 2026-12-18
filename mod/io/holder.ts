// Which conversation works in a folder: the newest word of the person decides.
import type { EngineInterface } from 'claude-code'
import { notBuilt } from '../core/built.ts'
import type { Held } from '../core/records.ts'
import type { Call, Found, Refusal, Scope, Unreadable, Written } from '../core/types.ts'

export function readHeld($: EngineInterface, scope: Scope): Promise<Found<Held>> {
  return notBuilt($, scope)
}

// Who typed a call

/** Run when the person types one of the two commands after which the calls of the model count as typed. */
export function noteStart($: EngineInterface, scope: Scope, page: 'start' | 'setup'): Promise<void> {
  return notBuilt($, scope, page)
}

/** Run at the start of each turn of the main conversation: a typed command gets its turn, or stops counting. */
export function noteTurn($: EngineInterface, turnId: string): Promise<void> {
  return notBuilt($, turnId)
}

/** Whether a call counts as typed by the person. `origin` is `null` for a tool call of the model's. */
export function countsAsTyped($: EngineInterface, origin: Call['origin'], operation: string): Promise<boolean> {
  return notBuilt($, origin, operation)
}

// Taking the folder

/** What a call is about to work on: a new work, one it names, or whichever stands in this folder. */
export type Goal =
  { readonly kind: 'new' } | { readonly kind: 'named'; readonly work: string } | { readonly kind: 'here' }

/** Whether a call may go on in its folder. */
export type Settled =
  /**
   * `work` is the one to take the folder for with `takeFolder`, and `null` for a new one, which `open` names itself, and
   * where no work stands here, so that nothing is taken. `note` is the sentence on the work last worked on there, or
   * `null` where there is nothing to say.
   */
  | { readonly kind: 'free'; readonly work: string | null; readonly note: string | null }
  /** The person was asked and said no. Nothing is changed, `answer` says where the work goes on, and the call ends with 1. */
  | { readonly kind: 'no'; readonly answer: string }
  | { readonly kind: 'declined'; readonly refusal: Refusal }

/**
 * Settles the folder, with one question to the person where the other conversation is still at work. The registry calls
 * it with `here` for each call that changes `the work`; `begin` and `open` call it themselves.
 */
export function settleFolder($: EngineInterface, call: Call, goal: Goal): Promise<Settled> {
  return notBuilt($, call, goal)
}

/**
 * Takes the folder for a work. It writes this conversation into the folder's file, whole, over an unreadable one too, and
 * also for a work that has no `work.json` yet. Where the work has one, it adds the conversation to the session without a
 * recorded end and sets `sentOn` to `null`. Then it drops what the store remembers of the work, ends a typed `start` and
 * the kept yes, and offers the tools. The log line is the caller's, and so is reading the state again afterwards.
 */
export function takeFolder($: EngineInterface, scope: Scope, work: string): Promise<Written> {
  return notBuilt($, scope, work)
}

/** Run at `session.end`. It keeps the id of a conversation that was cleared, and calls nothing: the time is short. */
export function noteEnd(conversation: string, reason: string): void {
  notBuilt(conversation, reason)
}

// The look

/** Where this conversation stands towards the folder. */
export type Standing =
  | { readonly kind: 'holds'; readonly held: Held }
  /** It held the folder and is not named there any more. `by` is `null` where the file is gone, as with its work. */
  | { readonly kind: 'replaced'; readonly by: Held | null }
  /** It never held the folder. */
  | { readonly kind: 'stranger' }
  /** It held the folder, and the file cannot be read now. Nothing is written into the work until it can. */
  | { readonly kind: 'unknown'; readonly file: Unreadable }

/** Reads the folder's file and compares. Which work this conversation held stands in `$.state`, so it lists no works. */
export function look($: EngineInterface, scope: Scope): Promise<Standing> {
  return notBuilt($, scope)
}
