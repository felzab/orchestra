// The message that asks a reader to read a fix, and what the program reads back from it.
import { briefTexts } from '../text/brief.ts'
import { fixMessageTexts as texts } from '../text/review-message.ts'
import { soFarTexts } from '../text/review-orders.ts'
import { asOneLine } from './order.ts'
import type { LedgerEntry, PlannedRequirement } from './records.ts'

export interface FixReading {
  readonly commit: string
  /** The tree to read, and the file with what the fix changed. */
  readonly tree: string
  readonly diff: string
  /** The ids of the ledger's entries the reader answers. Without any the message names requirements. */
  readonly entries: readonly string[]
  /** The ids of the requirements the item was given, or that got other words, since it was read, which the reader answers too. Left out, there are none. */
  readonly requirements?: readonly string[]
}

const labels = [texts.commit, texts.tree, texts.diff]

/** The lines of the message that `fixReadingOf` reads: one for the findings, one for the requirements, or both. */
export const fixMessage = ({ commit, tree, diff, entries, requirements = [] }: FixReading): string =>
  [
    texts.heading,
    ...[commit, tree, diff].map((value, index) => `${labels[index] ?? ''}${value}`),
    ...(entries.length === 0 ? [] : [`${texts.findings}${entries.join(', ')}`]),
    ...(requirements.length === 0 ? [] : [`${texts.requirements}${requirements.join(', ')}`]),
  ].join('\n')

/**
 * What the reader is asked, as a page that the message names, with the words of the `findings` asked about and none of how
 * they stand. Of one that nobody of `chain` found, the reader and those whose work it took up, it has the harm and the proof
 * too. Then the lines of the requirements that are `given`. `held` has the paths of the checklists that hold for what the
 * fix changed, where any does, and whether that is more than texts for readers, `unseen` are the files whose change no diff
 * shows, `soFar` is the page with what was found and decided, where there is one, and `isUse` is whether the reader is one who
 * tried the work out. `isSeen` is whether the reader has read all of the change already.
 */
export const fixPage = (
  findings: readonly LedgerEntry[],
  { chain, given, held, unseen, soFar, isUse, isSeen = false }: {
    readonly chain: readonly string[]
    readonly given: readonly PlannedRequirement[]
    readonly held: { readonly checklists: readonly string[]; readonly isCode: boolean } | null
    readonly unseen: Parameters<typeof texts.unseen>[0]
    readonly soFar: string | null
    readonly isUse: boolean
    readonly isSeen?: boolean
  },
): string => {
  const isOwn = ({ from = '' }: LedgerEntry): boolean => chain.includes(from.split(' ')[0] ?? '')
  const wordsOf = ({ id, class: weight, text }: LedgerEntry): string => texts.finding(id, weight ?? null, asOneLine(text))
  const decided = ({ mendedAs }: LedgerEntry): string => (mendedAs === undefined ? '' : texts.mendedAs(asOneLine(mendedAs)))
  const named = findings.filter(isOwn).map((one) => `${wordsOf(one)}${decided(one)}`)
  const handed = findings.filter((one) => !isOwn(one)).map((one) => {
    const { harm = '', proof = '' } = one
    return `${wordsOf(one)}${texts.shownBy(asOneLine(harm), asOneLine(proof))}${decided(one)}`
  })
  const lines = given.map(({ id, statement, source, kind, proof }) =>
    briefTexts.requirement(id, asOneLine(statement), asOneLine(source), asOneLine(kind === undefined ? proof : `${kind}: ${proof}`)),
  )
  const parts = [
    ...[findings.length === 0 ? texts.asksGiven(isSeen) : texts.asks, isUse ? texts.useAgain : null, unseen.length === 0 ? null : texts.unseen(unseen), named.length === 0 ? null : texts.named(named), handed.length === 0 ? null : texts.handed(handed), lines.length === 0 ? null : texts.given(lines)],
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
  const [commit = '', tree = '', diff = ''] = values
  const idsIn = (label: string, line = ''): readonly string[] => (line.startsWith(label) ? line.slice(label.length).split(', ').filter((id) => id !== '') : [])
  const [first, second] = lines.slice(labels.length)
  const entries = idsIn(texts.findings, first)
  const requirements = idsIn(texts.requirements, entries.length === 0 ? first : second)
  if (start === -1 || values.includes('') || entries.length + requirements.length === 0) return null
  return { commit, tree, diff, entries, ...(requirements.length === 0 ? {} : { requirements }) }
}
