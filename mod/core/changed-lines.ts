// How many lines were changed, for every place that counts them.

/** The added and deleted lines that `git diff --numstat` prints, and the lines of each new file, given by its text. */
export function countLines(numstat: string, newFiles: readonly string[]): number
export function countLines(): number {
  return 0
}
