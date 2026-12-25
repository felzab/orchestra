// The message that asks a reader to read a fix, and what the program reads back from it.
import { fixMessageTexts as texts } from '../text/review-message.ts'
import { soFarTexts } from '../text/review-orders.ts'
import { asOneLine } from './order.ts'
import type { LedgerEntry } from './records.ts'

export interface FixReading {
  readonly commit: string
  /** The tree to read, and the file with what the fix changed. */
  readonly tree: string
  readonly diff: string
  /** The ids of the ledger's entries the reader answers. */
  readonly entries: readonly string[]
}

const labels = [texts.commit, texts.tree, texts.diff, texts.findings]

/** The five lines of the message that `fixReadingOf` reads. */
export const fixMessage = ({ commit, tree, diff, entries }: FixReading): string =>
  [
    texts.heading,
    ...[commit, tree, diff, entries.join(', ')].map((value, index) => `${labels[index] ?? ''}${value}`),
  ].join('\n')

/**
 * What the reader is asked, as a page that the message names, with the words of the `findings` asked about and none of how
 * they stand. `held` has the paths of the checklists that hold for what the fix changed, where any does, and whether that is
 * more than texts for readers, `unseen` are the files whose change no diff shows, and `soFar` is the page with what was found
 * and decided, where there is one.
 */
export const fixPage = (
  findings: readonly LedgerEntry[],
  held: { readonly checklists: readonly string[]; readonly isCode: boolean } | null,
  unseen: Parameters<typeof texts.unseen>[0],
  soFar: string | null,
): string => {
  const named = findings.map(({ id, class: weight = null, text }) => texts.finding(id, weight, asOneLine(text)))
  const parts = [
    ...[texts.asks, unseen.length === 0 ? null : texts.unseen(unseen), texts.named(named)],
    ...[held && texts.heldTo(held.checklists, held.isCode), soFar && soFarTexts.named(soFar)],
  ]
  return `${parts.filter((one) => one !== null).join('\n\n')}\n`
}

/** What a message asks to be read, wherever its block begins, or `null` where it holds none. */
export function fixReadingOf(message: string): FixReading | null {
  const all = message.split('\n')
  const start = all.indexOf(texts.heading)
  const lines = all.slice(start + 1)
  const values = labels.map((label, index) => {
    const line = lines[index] ?? ''
    return line.startsWith(label) ? line.slice(label.length) : ''
  })
  const [commit = '', tree = '', diff = '', entries = ''] = values
  if (start === -1 || values.includes('')) return null
  return { commit, tree, diff, entries: entries.split(', ') }
}
