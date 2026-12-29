// What `git diff --numstat -z --find-renames` prints, read.

export interface Changes {
  /** How many files differ, a moved one counted once. */
  readonly files: number
  /** The added and deleted lines, without those of lock files, which say nothing of the size of a work. */
  readonly lines: number
  /** Whether a file changed in which Git counts no lines, such as a workbook. */
  readonly hasUncounted: boolean
}

/** Whether a program wrote the file to fix the versions of packages. */
const isLockFile = (path: string): boolean =>
  /(?:^|\/)(?:[^/]*[.-]lock(?:\.(?:json|ya?ml))?|bun\.lockb|npm-shrinkwrap\.json|gradle\.lockfile|go\.sum|Package\.resolved)$/.test(
    path,
  )

export function changesIn(numstat: string): Changes {
  // Behind the numbers of a moved file stand an empty name, the old one and the new one, and a file in which Git counts no lines
  // has a hyphen for each number: https://git-scm.com/docs/git-diff, "Other diff formats".
  const rows = [...numstat.matchAll(/(\d+|-)\t(\d+|-)\t(?:\0[^\0]+\0)?([^\0]+)\0/gy)]
  const counted = rows.filter(([, added, , path = '']) => added !== '-' && !isLockFile(path))
  return {
    files: rows.length,
    lines: counted.reduce((sum, [, added, deleted]) => sum + Number(added) + Number(deleted), 0),
    hasUncounted: rows.some(([, added]) => added === '-'),
  }
}
