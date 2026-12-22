// Which title a conversation gets from the record of its work, and which one orchestra last set there.
import { findOpenSession } from './holder.ts'
import type { Session, Work } from './records.ts'

/**
 * The session's name, and behind it ` (c)`, ` (c2)` and so on in each further conversation of the session, by its place
 * among them. `null` where the conversation is none of them.
 */
export function titleFor({ name, conversations }: Session, conversation: string): string | null {
  const place = conversations.findIndex(({ id }) => id === conversation)
  if (place <= 0) return place === 0 ? name : null
  return `${name} (c${place === 1 ? '' : String(place)})`
}

/** The title this work records as the one orchestra last set in the conversation, with when that entry was made. */
export function titleIn(work: Work, conversation: string): { readonly title: string; readonly since: string } | null {
  const entries = work.sessions.flatMap(({ conversations }) => conversations)
  const last = entries.findLast(({ id, title }) => id === conversation && title !== null)
  return last?.title == null ? null : { title: last.title, since: last.since }
}

/**
 * The sessions with this title as the one last set in the conversation: the open session holds it, and what an earlier
 * one recorded goes, so that no older title counts as orchestra's again. With `null` none is left.
 */
export function withTitle(work: Work, conversation: string, title: string | null): Pick<Work, 'sessions'> {
  const open = findOpenSession(work)
  return {
    sessions: work.sessions.map((session) => ({
      ...session,
      conversations: session.conversations.map((one) =>
        one.id === conversation ? { ...one, title: session === open ? title : null } : one,
      ),
    })),
  }
}
