// Which of the person's rulings still count.
import type { Ruling } from './records.ts'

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
