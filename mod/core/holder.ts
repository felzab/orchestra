// Who typed a call, and what the record of a work says of its sessions and agents.
import type { TypedStart } from '../../types/index.d.ts'
import type { Conversation, Helper, Session, Work } from './records.ts'

// Who typed a call

/** What stands in the state once a page was typed. A `start` that still counts outlives a typed `setup`. */
export function typePage(old: TypedStart | null, page: TypedStart['page']): TypedStart {
  return page === 'setup' && old?.page === 'start' ? { page: 'start', turnId: null, isSetUp: true } : { page, turnId: null }
}

/** What is left of a typed page at the start of a turn: a `setup` counts in its own turn alone. */
export function beginTurn(typed: TypedStart, turnId: string): TypedStart | null {
  if (typed.turnId === null) return { ...typed, turnId }
  if (typed.turnId === turnId) return typed
  return typed.page === 'setup' ? null : { page: 'start', turnId: typed.turnId }
}

/** Whether the kind of an event's origin is the person: their prompt, or their phone. */
export const isFromPerson = (origin: string | null): boolean => origin === 'composer' || origin === 'bridge'

/** `origin` is the kind of the event's origin, or `null` for a tool call of the model's. */
export function isTypedCall(origin: string | null, typed: TypedStart | null, operation: string): boolean {
  if (origin !== null) return isFromPerson(origin)
  return typed !== null && (typed.page === 'start' || operation === 'config')
}

// What a work's record says

export const minutesBetween = (from: number, to: number): number => Math.max(0, Math.floor((to - from) / 60_000))

export function findOpenSession(work: Work): Session | null {
  return work.end === null ? (work.sessions.findLast((session) => session.end === null) ?? null) : null
}

/** A helper at work again, or stopped in that round, counts too, though the report of an earlier round stands. */
export const hasNotReported = ({ report, state }: Helper): boolean =>
  report === null || state === 'dispatched' || state === 'running' || state === 'stopped'

/** Whether one of these agents has taken up the work of this one, which is then no longer to be named as cut off. */
export const isTakenUp = ({ name }: Pick<Helper, 'name'>, helpers: readonly Helper[]): boolean =>
  helpers.some(({ errand }) => errand?.succeeds === name)

/**
 * The work's sessions with what `change` gives for one of them, or `null` where it gives none and where there is no such
 * session. `name` is `null` for the open one.
 */
export function withSession(
  work: Work,
  name: string | null,
  change: (session: Session, work: Work) => Partial<Session> | null,
): Pick<Work, 'sessions'> | null {
  const own = name === null ? findOpenSession(work) : work.sessions.find((session) => session.name === name)
  const fields = own ? change(own, work) : null
  return fields === null ? null : { sessions: work.sessions.map((session) => (session === own ? { ...session, ...fields } : session)) }
}

/** The sessions with this conversation in the open one, or `null` where it stands there already. */
export const goOnWith = (work: Work, conversation: Conversation): Pick<Work, 'sessions'> | null =>
  withSession(work, null, ({ conversations }) =>
    conversations.some(({ id }) => id === conversation.id) ? null : { conversations: [...conversations, conversation] },
  )
