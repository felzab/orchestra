// The open questions to the person: entries of the ledger of the kind `question` with the holder `person`. An agent's
// question to the coordinator has the same kind and another holder, and is none of them.
import type { LedgerEntry } from './records.ts'

export const kind = 'question'
export const holder = 'person'

/**
 * The open question to the person that this text asks, or `null`: the same text, or one of the two with a line break
 * behind it and then more, such as a sketch. Of several it is the one closest in length, and of two alike the older. An
 * entry holds its text with the secrets taken out, so `text` is given as `maskWords` leaves it.
 */
export function matchQuestion(entries: readonly LedgerEntry[], text: string): LedgerEntry | null {
  const isSame = (entry: LedgerEntry): boolean => isSameQuestion(entry.text, text)
  const farFrom = (entry: LedgerEntry): number => Math.abs(entry.text.length - text.length)
  const matching = entries.filter((entry) => isForPerson(entry) && isSame(entry))
  return matching.sort((one, other) => farFrom(one) - farFrom(other))[0] ?? null
}

/** Whether both ask the same, as `matchQuestion` compares them. */
export const isSameQuestion = (one: string, other: string): boolean => goesOn(one, other) || goesOn(other, one)

/** Whether `longer` is this text, alone or with more on the lines below it. */
const goesOn = (text: string, longer: string): boolean =>
  text !== '' && longer.startsWith(text) && /^[^\S\n]*(?:\n|$)/.test(longer.slice(text.length))

export const isForPerson = (entry: LedgerEntry): boolean => entry.kind === kind && entry.holder === holder

/**
 * Whether the entry is a finding, or was one before it became a question. `judge` alone writes `from`, and what an agent
 * met beside its task has no class.
 */
export const isFinding = (entry: LedgerEntry): boolean => entry.class !== undefined || entry.from !== undefined

/** The note with these words below what it holds, where they do not stand in it already. */
export const addNote = (old: string | undefined, words: string): string =>
  old === undefined ? words : `\n${old}\n`.includes(`\n${words}\n`) ? old : `${old}\n${words}`
