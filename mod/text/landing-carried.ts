// What is read where a landing meets the person's uncommitted changes.

const named = (paths: readonly string[]): string => paths.map((path) => JSON.stringify(path)).join(', ')

export const landingCarriedTexts = {
  /** `changed` are the files with a change of the person's, and `ignored` those of theirs that git ignores. */
  carried: (changed: readonly string[], ignored: readonly string[]): string => {
    const ofChanged =
      `This landing touches ${named(changed)}, where the person has a change that is not committed: the same call goes ` +
      "on once the person's change there is committed by its path"
    const ofIgnored =
      `This landing would write over ${named(ignored)}, which the person keeps where git ignores it, and leave no ` +
      'copy: the same call goes on once that is moved to another place or name'
    return [...(changed.length === 0 ? [] : [ofChanged]), ...(ignored.length === 0 ? [] : [ofIgnored])].join('. ')
  },
}
