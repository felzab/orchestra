/** What a person reads of a file that a later orchestra wrote. */
export const recordSentences = {
  /** `version` is `null` where the file names none. */
  newer: (version: string | null) =>
    `This work was written by ${version === null ? 'a later orchestra' : `orchestra ${version}`}. Update orchestra to go on with it.`,
}
