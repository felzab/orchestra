// Fits the start view, what `begin` says of the one work it goes on with, into its size.

/** The most bytes of the view. Each conversation of a work pays for them. */
const most = 2000

/** A part of the view, in its place. */
export interface ViewPart {
  readonly lines: readonly string[]
  /** What stands in their place where the view would pass its size. Without it the part is never left out. */
  readonly count?: string
}

const bytesOf = (lines: readonly string[]): number =>
  lines.reduce((sum, line) => sum + new TextEncoder().encode(line).length + 1, 0)

/**
 * The lines of the view. What is never left out is laid down first, also where it passes the size alone, and then each
 * other part in turn stands whole where it still fits, and as its count where it does not.
 */
export function composeView(parts: readonly ViewPart[]): readonly string[] {
  const laid = parts.map(({ lines, count }) => (count === undefined || lines.length === 0 ? lines : [count]))
  // The last line has no line break behind it.
  let size = bytesOf(laid.flat()) - 1
  for (const [index, { lines }] of parts.entries()) {
    const grown = size - bytesOf(laid[index] ?? []) + bytesOf(lines)
    if (grown > most && grown > size) continue
    laid[index] = lines
    size = grown
  }
  return laid.flat()
}
