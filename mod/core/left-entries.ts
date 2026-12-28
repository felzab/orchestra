// The project's list of what ended works left open. Works of earlier versions of orchestra left findings of agents there,
// and what the person or Claude decided on them still holds: such an entry stands in the list and waits for nobody.
import type { LedgerEntry } from './records.ts'

/** The holder of what Claude left as it is by itself, without a question to the person. */
export const nobody = 'nobody'

/** Whether the person let the entry stand, by a ruling, or Claude what lay outside their request. */
export const isLetStand = ({ holder, ruling }: LedgerEntry): boolean => (holder === 'person' && ruling !== undefined) || holder === nobody

/**
 * The entries of one work that wait, those that were let stand, and those about orchestra itself. One of these says so in its
 * text, and may name others by their ids in brackets. One of those that is the person's or important waits all the same,
 * since a text can name an entry for another reason too.
 */
export function sortEntries<T extends LedgerEntry>(items: readonly T[]) {
  const reports = items.filter(({ kind, text }) => kind === 'finding' && /\bto report\b.*\borchestra's own\b/is.test(text))
  const isMinor = ({ kind, holder, class: weight }: LedgerEntry): boolean =>
    kind === 'finding' && holder === 'coordinator' && weight !== 'important'
  const isOwnFault = (entry: LedgerEntry): boolean =>
    reports.some((one) => one === entry || (isMinor(entry) && one.text.includes(`(${entry.id})`)))
  const others = items.filter((entry) => !isOwnFault(entry))
  return {
    waiting: others.filter((entry) => !isLetStand(entry)),
    letStand: others.filter(isLetStand),
    ownFaults: items.filter(isOwnFault),
  }
}
