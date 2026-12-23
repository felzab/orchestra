// Where a requirement comes from, and which of the person's rulings still count.
import type { Ruling } from './records.ts'

/** What the source of a requirement names. */
interface Source {
  /** The numbers of sentences of the request. */
  readonly sentences: readonly number[]
  readonly rulings: readonly number[]
  /** What it was derived from, in words. */
  readonly derived: string | null
}

/**
 * Reads `sentence <n>` and `ruling <n>`, several set apart by commas, and `derived: <part>` last or alone, whose words may
 * hold commas themselves. Any other form gives `null`.
 */
export function readSource(text: string): Source | null {
  const match = /^(?:(.*?),)??\s*derived:(.*)$/su.exec(text)
  const before = match === null ? text : match[1]
  const derived = match?.[2]?.trim() ?? null
  if (derived === '') return null
  const sentences: number[] = []
  const rulings: number[] = []
  for (const part of before?.split(',') ?? []) {
    const [, kind, number] = /^(sentence|ruling) ([1-9]\d*)$/u.exec(part.trim()) ?? []
    if (kind === undefined) return null
    const numbers = kind === 'sentence' ? sentences : rulings
    numbers.push(Number(number))
  }
  return { sentences, rulings, derived }
}

/** A ruling that counts, with each number it is known by. */
interface StandingRuling {
  readonly ruling: Ruling
  readonly numbers: readonly number[]
}

/**
 * The rulings that count, by the order of `rulings.jsonl`. A line that replaces another with the same answer widens it and
 * counts under the numbers of both. One with another answer ends it, and so does one that withdraws it.
 */
export function standingRulings(rulings: readonly Ruling[]): readonly StandingRuling[] {
  let standing: readonly StandingRuling[] = []
  for (const ruling of rulings) {
    const { number, answer, replaces, withdraws } = ruling
    const widened = standing.find(
      (one) => one.numbers.some((each) => each === replaces) && one.ruling.answer === answer,
    )
    standing = [
      ...standing.filter(({ numbers }) => !numbers.some((each) => each === replaces || each === withdraws)),
      { ruling, numbers: [...(widened?.numbers ?? []), number] },
    ]
  }
  return standing
}

/**
 * What keeps the person's word from allowing a change of what comes from `source`, or `null`: none is given where the source
 * is their own words, the one given does not count, or it is no later than each ruling the source names. One that was
 * widened is as old as its first number, so that the same words, said again, allow nothing. `standing` are the rulings
 * that count.
 */
export function judgeRuling(
  source: string,
  ruling: number | undefined,
  standing: readonly StandingRuling[],
): 'needed' | 'notStanding' | 'notLater' | null {
  const read = readSource(source)
  // A source in another form may be the person's words too.
  if (ruling === undefined) return read === null || read.sentences.length + read.rulings.length > 0 ? 'needed' : null
  const firstOf = (number: number): number | undefined =>
    standing.find(({ numbers }) => numbers.includes(number))?.numbers[0]
  const first = firstOf(ruling)
  if (first === undefined) return 'notStanding'
  return read?.rulings.some((number) => first <= (firstOf(number) ?? number)) === true ? 'notLater' : null
}
