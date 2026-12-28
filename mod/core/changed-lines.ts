// What was changed between two commits, for every place that counts it.
import { isLockFile } from './file-kinds.ts'

export interface Changes {
  /** Each path that differs, by its name as it is, both of a moved file. */
  readonly paths: readonly string[]
  /** The added and deleted lines, with those of a new file. A file that was only moved counts none. */
  readonly changedLines: number
  /** The same without lock files, whose lines say nothing of the size of the work. Each bound is held to it. */
  readonly size: number
  /** Whether a file changed in which Git counts no lines, such as a workbook. */
  readonly hasUncounted: boolean
}

/** What `git diff --numstat -z --find-renames` prints, read. */
export function changesIn(numstat: string): Changes {
  // Behind the numbers of a moved file stand an empty name, the old one and the new one: https://git-scm.com/docs/git-diff, "Other diff formats".
  const files = [...numstat.matchAll(/(\d+|-)\t(\d+|-)\t(?:\0([^\0]+)\0)?([^\0]+)\0/gy)].map(([, added = '', deleted = '', old, path = '']) => ({
    names: old === undefined ? [path] : [old, path],
    // A binary file has a hyphen in the place of each number.
    lines: added === '-' ? null : Number(added) + Number(deleted),
    isLock: isLockFile(path),
  }))
  const sum = (some: typeof files): number => some.reduce((all, { lines }) => all + (lines ?? 0), 0)
  return {
    paths: files.flatMap(({ names }) => names).sort(),
    changedLines: sum(files),
    size: sum(files.filter(({ isLock }) => !isLock)),
    hasUncounted: files.some(({ lines }) => lines === null),
  }
}
