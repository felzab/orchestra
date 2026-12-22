// How many lines were changed, for every place that counts them.

/**
 * The added and deleted lines that `git diff --numstat` prints, called without `-z`, and the lines of each new file, given
 * by its text. A binary file counts as no line.
 */
export function countLines(numstat: string, newFiles: readonly string[]): number {
  // A binary file has a hyphen in the place of each number.
  const changed = [...numstat.matchAll(/^(\d+)\t(\d+)\t/gm)].map(
    ([, added, deleted]) => Number(added) + Number(deleted),
  )
  return [...changed, ...newFiles.map(linesOf)].reduce((sum, count) => sum + count, 0)
}

/**
 * As git counts them: a last line without an end is one too, and a NUL near the beginning makes a file binary. A new file
 * is binary by its content alone here: that `.gitattributes` calls it so is not seen.
 */
function linesOf(text: string): number {
  if (text === '' || text.slice(0, 8000).includes('\0')) return 0
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0)
}
