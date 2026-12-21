// Who typed a call, and whether it may go on in a folder where another conversation is named. Both from plain facts.
import type { TypedStart } from '../../types/index.d.ts'
import type { Conversation, Helper, SentOn, Session, Work } from './records.ts'

// Who typed a call

/** What stands in the state once a page was typed. A `start` that still counts outlives a typed `setup`. */
export function typePage(old: TypedStart | null, page: TypedStart['page']): TypedStart {
  return page === 'setup' && old?.page === 'start' ? old : { page, turnId: null }
}

/** What is left of a typed page at the start of a turn: a `setup` counts in its own turn alone. */
export function beginTurn(typed: TypedStart, turnId: string): TypedStart | null {
  if (typed.turnId === null) return { ...typed, turnId }
  return typed.page === 'setup' && typed.turnId !== turnId ? null : typed
}

/** Whether the kind of an event's origin is the person: their prompt, or their phone. */
export const isFromPerson = (origin: string | null): boolean => origin === 'composer' || origin === 'bridge'

/** `origin` is the kind of the event's origin, or `null` for a tool call of the model's. */
export function isTypedCall(origin: string | null, typed: TypedStart | null, operation: string): boolean {
  if (origin !== null) return isFromPerson(origin)
  return typed !== null && (typed.page === 'start' || operation === 'config')
}

// Going on beside another conversation

/** What decides about a call in a folder where another conversation is named. */
export interface Facts {
  readonly now: number
  readonly isTyped: boolean
  /** Whether this conversation has held the folder. */
  readonly hasHeld: boolean
  /** The conversation that was cleared right before this one began, or `null`. */
  readonly clearedFrom: string | null
  /** The conversation whose place the person has said yes to taking in this folder, or `null`. */
  readonly yesFor: string | null
  readonly named: string
  /** Whether the session of the named conversation's work has no recorded end. */
  readonly isOpen: boolean
  readonly sentOn: SentOn | null
  /** When the last line of that work's log was written, or `null` where none can be read. */
  readonly lastLineAt: number | null
  /** The names of that session's helpers that are recorded as running. */
  readonly running: readonly string[]
  /** Whether the person's stop stands in that session, so that nobody is at work there but a helper still running. */
  readonly isStopped: boolean
  /** Whether another program holds one of the files that say how long ago the work went on. */
  readonly isShut: boolean
}

export type Verdict = 'goesOn' | 'asks' | 'declined' | 'unknown'

const minute = 60_000
const quietAfter = 5 * minute
/** Longer, since a takeover costs a helper at work what it has not committed. */
const quietAfterWithHelpers = 60 * minute

export function judge(facts: Facts): Verdict {
  if (!facts.isTyped) return facts.isOpen || facts.hasHeld ? 'declined' : 'goesOn'
  const isSettled = facts.named === facts.clearedFrom || facts.named === facts.yesFor || facts.sentOn !== null
  if (!facts.isOpen || isSettled) return 'goesOn'
  if (facts.isShut) return 'unknown'
  if (facts.lastLineAt === null) return 'goesOn'
  if (facts.isStopped && facts.running.length === 0) return 'goesOn'
  const limit = facts.running.length > 0 ? quietAfterWithHelpers : quietAfter
  return facts.now - facts.lastLineAt < limit ? 'asks' : 'goesOn'
}

export const minutesBetween = (from: number, to: number): number => Math.max(0, Math.floor((to - from) / minute))

// What a work's record says

export function findOpenSession(work: Work): Session | null {
  return work.end === null ? (work.sessions.findLast((session) => session.end === null) ?? null) : null
}

/** A helper at work again counts too, though the report of an earlier round stands. */
export const hasNotReported = (helper: Helper): boolean =>
  helper.report === null || helper.state === 'dispatched' || helper.state === 'running'

/**
 * The fields that change where a conversation goes on with a work, or `null` where they stand so already. One that was
 * named for it already sent the person on itself, so its next call leaves `sentOn` for the conversation they went to.
 */
export function goOnWith(
  work: Work,
  conversation: Conversation,
  wasNamed: boolean,
): Pick<Work, 'sentOn' | 'sessions'> | null {
  const open = findOpenSession(work)
  const isMissing = open !== null && !open.conversations.some((known) => known.id === conversation.id)
  // One that is missing was not the one that sent the person on, though the folder names it by now.
  const sentOn = wasNamed && !isMissing ? work.sentOn : null
  if (!isMissing && work.sentOn === sentOn) return null
  const sessions = work.sessions.map((session) =>
    isMissing && session === open ? { ...session, conversations: [...session.conversations, conversation] } : session,
  )
  return { sentOn, sessions }
}
