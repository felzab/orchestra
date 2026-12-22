// What is read where a landing meets the person's uncommitted changes.

const named = (paths: readonly string[]): string => paths.map((path) => JSON.stringify(path)).join(', ')

export const landingCarriedTexts = {
  /**
   * `changed` are the files with a change of the person's, `unsaved` those that git does not know or ignores, and
   * `halfStaged` those of `changed` whose staged version is not the one on the disk.
   */
  carried: (changed: readonly string[], unsaved: readonly string[], halfStaged: readonly string[]): string => {
    const [isOneChanged, isOneUnsaved] = [changed.length === 1, unsaved.length === 1]
    const ofChanged =
      `The person has changes in ${named(changed)} that are not saved in Git yet, and this work changes the same ` +
      `${isOneChanged ? 'file' : 'files'}. The person's ${isOneChanged ? 'file was left as it is' : 'files were left as they are'}.` +
      // Git calls a file changed that it may not even read.
      ` If the person changed nothing in ${isOneChanged ? 'it' : 'one of them'}, another program holds that file open, ` +
      'and closing it there is enough.' +
      (halfStaged.length === 0
        ? ''
        : ` Git also holds an earlier version of ${named(halfStaged)} that was marked for the next commit (staged). Commit ` +
          'that one first, without naming the file: committing by the path would lose it.')
    const ofUnsaved =
      `The person keeps ${named(unsaved)}, which ${isOneUnsaved ? 'is' : 'are'} not saved in Git, and this work brings ` +
      'something else to the same place. What the person has there could be lost, so it was left as it is.'
    const toMove = `${named(unsaved)} ${isOneUnsaved ? 'is' : 'are'} moved or renamed`
    const toCommit =
      `the person's changes in ${named(changed)} are committed in Git, each file by its path, unless both changed the ` +
      'same lines'
    if (unsaved.length === 0) return `${ofChanged} The work can land by the same call once ${toCommit}`
    if (changed.length === 0) return `${ofUnsaved} The work can land by the same call once ${toMove}`
    return `${ofChanged} ${ofUnsaved} The work can land by the same call once both are done: ${toMove}, and ${toCommit}`
  },
  unknown:
    "Orchestra could not find out whether this work would write over a file of the person's, so it was not landed. " +
    'What "git status --ignored" says in the project\'s folder may show why. The work can land by the same call once ' +
    'that ends without an error',
}
