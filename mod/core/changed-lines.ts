// How many lines were changed, for every place that counts them.

/** The added and deleted lines that `git diff --numstat` prints, called without `-z`. A binary file counts as no line. */
export function countLines(numstat: string): number {
  // A binary file has a hyphen in the place of each number.
  return [...numstat.matchAll(/^(\d+)\t(\d+)\t/gm)].reduce((sum, [, added, deleted]) => sum + Number(added) + Number(deleted), 0)
}
