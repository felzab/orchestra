// The file that another program holds open, as git names it.

/**
 * Its path as git wrote it, from the folder's top, or `null` where git failed for another reason. Of several files git
 * names the first alone. A file this account may not read gives the same words.
 */
export function heldFileIn(stderr: string): string | null {
  // The first is what `git add` and a merge say of a file they read, the second what a merge says of one it replaces. No
  // name is taken apart: git writes one with a quote or a letter outside ASCII as it is.
  const said = /^error: (?:open\("(.+)"\): Permission denied|unable to unlink old '(.+)': Invalid argument)$/m.exec(
    stderr,
  )
  return said?.[1] ?? said?.[2] ?? null
}
