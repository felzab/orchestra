// What of a work is still to be checked. Every bound stands here.
import type { Work } from './work.ts'

/** `all`: nobody has looked at all of it since the last wish. */
export type Due = 'all'

/** What keeps a work open until somebody has looked, or `null`. */
export function dueOf({ kind, level, wishAt, checks }: Work): Due | null {
  if (kind === 'question' || level === 'unchecked') return null
  const looks = checks.flatMap((check) => (check.errand === 'all' ? check.looks : []))
  return looks.some(({ askedAt, answeredAt }) => answeredAt !== null && askedAt >= wishAt) ? null : 'all'
}
